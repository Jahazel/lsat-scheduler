import { DAY_ORDER, generateWeek, type WeekShapeOptions } from "./engine";
import type { ApprovedPracticeTestResult } from "./practiceTestResult";
import { planCoversWeek } from "./planCoverage";
import type { PlanStatus } from "./planStatus";
import { newestApprovedSnapshots, nextWeekOptions, performanceTrend } from "./nextWeekInputs";
import { addDays, currentWeekOf, dateInScheduleTimezone, uploadWeekOf, daysSinceMonday } from "./scheduleDates";
import { unscheduledDaySentence } from "./scheduleReasonText";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";
import type {
  Activity,
  ApprovedAnalyticsSnapshot,
  DayOfWeek,
  PersistedWeeklySchedule,
  PlanningAnalytics,
  RulesConfig,
  Student,
  WeeklySchedule,
} from "./types";

export interface CurrentWeekRepositories {
  snapshots: {
    listEligibleForStudent(studentId: string): Promise<ApprovedAnalyticsSnapshot[]>;
  };
  practiceTestResults: {
    listForStudent(studentId: string): Promise<ApprovedPracticeTestResult[]>;
  };
  weeklySchedules: {
    findByStudentAndWeek(studentId: string, weekStartDate: string): Promise<PersistedWeeklySchedule | null>;
    listBeforeWeek(studentId: string, weekStartDate: string): Promise<PersistedWeeklySchedule[]>;
    /** Inserts once per student and week, returning the saved record on a conflict. */
    create(schedule: PersistedWeeklySchedule): Promise<PersistedWeeklySchedule>;
  };
  activityCheckIns: {
    ensureForSchedule(schedule: PersistedWeeklySchedule): Promise<void>;
  };
}

export type LoadOrGenerateCurrentWeekResult =
  | { kind: "analytics_required" }
  | { kind: "plan_required" }
  | { kind: "schedule"; schedule: PersistedWeeklySchedule; nextWeek: PersistedWeeklySchedule | null }
  | { kind: "next_week_preview"; schedule: PersistedWeeklySchedule };

// The scheduling policy version recorded on every newly created weekly
// schedule. Saved schedules keep the version they were created with.
export const SCHEDULING_POLICY_VERSION = "adaptive-weekly-schedule-v3";

interface LoadOrGenerateCurrentWeekInput extends CurrentWeekRepositories {
  studentId: string;
  student: Student;
  studentName: string;
  rules: RulesConfig;
  now: () => Date;
  plan: PlanStatus;
}

export function approvedForWeek<Approval extends { approvedAt: string }>(
  approvals: Approval[],
  weekStartDate: string,
) {
  return approvals.filter((approval) => uploadWeekOf(new Date(approval.approvedAt)) === weekStartDate);
}

function approvedUpToWeek<Approval extends { approvedAt: string }>(
  approvals: Approval[],
  weekStartDate: string,
) {
  return approvals.filter((approval) => uploadWeekOf(new Date(approval.approvedAt)) <= weekStartDate);
}

export const isUploadWeekend = (now: Date) => uploadWeekOf(now) !== currentWeekOf(now);

export function nextWeekHasUpload(snapshots: ApprovedAnalyticsSnapshot[], now: Date) {
  const nextWeek = addDays(currentWeekOf(now), 7);
  return approvedForWeek(snapshots, nextWeek).length > 0;
}

export function showsUploadReminder(snapshots: ApprovedAnalyticsSnapshot[], now: Date) {
  return isUploadWeekend(now) && !nextWeekHasUpload(snapshots, now);
}

export const currentDayOfWeek = (now: Date): DayOfWeek => DAY_ORDER[daysSinceMonday(dateInScheduleTimezone(now))];

export function generateRemainingWeek(
  student: Student,
  analytics: PlanningAnalytics,
  rules: RulesConfig,
  studentName: string,
  options: WeekShapeOptions & { createdOn: DayOfWeek },
) {
  return remainingSchedule(generateWeek(student, analytics, rules, studentName, options), options.createdOn);
}

function remainingSchedule(schedule: WeeklySchedule, currentDay: DayOfWeek): WeeklySchedule {
  const currentIndex = DAY_ORDER.indexOf(currentDay);
  const days = { ...schedule.days };
  let reasons = [...(schedule.reasons ?? [])];
  for (const day of DAY_ORDER.slice(0, currentIndex)) {
    if (days[day].type !== "rest") {
      days[day] = { day, type: "unscheduled", activities: [], totalMinutes: 0 };
      reasons = reasons.filter((reason) =>
        reason.placement.scope !== "day" || reason.placement.day !== day);
      reasons.push({ code: "unscheduled_day", placement: { scope: "day", day },
        sentence: unscheduledDaySentence(currentDay) });
    }
  }
  return { ...schedule, days, reasons };
}

export function scheduleActivityId(day: DayOfWeek, activityIndex: number) {
  return `${day}:${activityIndex}`;
}

export function plannedActivityMinutes(activity: Activity) {
  return activity.kind === "LR" || activity.kind === "RC"
    ? activity.drillMinutes + (activity.reviewMinutes ?? 0)
    : activity.minutes;
}

export async function loadOrGenerateCurrentWeek(
  input: LoadOrGenerateCurrentWeekInput
): Promise<LoadOrGenerateCurrentWeekResult> {
  const now = input.now();
  const weekStartDate = currentWeekOf(now);
  const nextWeekStartDate = addDays(weekStartDate, 7);
  const existing = await input.weeklySchedules.findByStudentAndWeek(input.studentId, weekStartDate);
  const builtAhead = existing && currentWeekOf(new Date(existing.generatedAt)) < weekStartDate;
  const opens = (existing && !builtAhead)
    || planCoversWeek(input.plan, weekStartDate, builtAhead ? "open_built_ahead" : "start_upload");
  if (!opens) {
    const saved = isUploadWeekend(now) && await input.weeklySchedules.findByStudentAndWeek(input.studentId, nextWeekStartDate);
    return saved ? { kind: "next_week_preview", schedule: saved } : { kind: "plan_required" };
  }

  let eligibleSnapshots: Promise<ApprovedAnalyticsSnapshot[]> | undefined;
  const snapshots = () => (eligibleSnapshots ??= input.snapshots.listEligibleForStudent(input.studentId));
  const current = existing
    ?? await buildAndSaveWeek(input, await snapshots(), weekStartDate, currentDayOfWeek(now));
  if (current) await input.activityCheckIns.ensureForSchedule(current);

  const nextWeek = isUploadWeekend(now)
    && planCoversWeek(input.plan, nextWeekStartDate, current ? "build_next_week" : "start_upload")
    ? await input.weeklySchedules.findByStudentAndWeek(input.studentId, nextWeekStartDate)
      ?? await buildAndSaveWeek(input, await snapshots(), nextWeekStartDate, "MONDAY")
    : null;
  if (current) return { kind: "schedule", schedule: current, nextWeek };
  return nextWeek ? { kind: "next_week_preview", schedule: nextWeek } : { kind: "analytics_required" };
}

async function buildAndSaveWeek(
  input: LoadOrGenerateCurrentWeekInput,
  eligibleSnapshots: ApprovedAnalyticsSnapshot[],
  weekStartDate: string,
  createdOn: DayOfWeek,
) {
  const [latestSnapshot] = newestApprovedSnapshots(approvedForWeek(eligibleSnapshots, weekStartDate));
  if (!latestSnapshot) return null;
  const { analytics, sourceSnapshotIds } = performanceTrend(
    approvedUpToWeek(eligibleSnapshots, weekStartDate), weekStartDate);
  const [practiceTest] = approvedForWeek(await input.practiceTestResults.listForStudent(input.studentId), weekStartDate)
    .filter((result) => new Date(result.approvedAt) >= new Date(latestSnapshot.approvedAt))
    .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt) || a.id.localeCompare(b.id));

  const history = await input.weeklySchedules.listBeforeWeek(input.studentId, weekStartDate);
  const options = nextWeekOptions({
    weekOf: weekStartDate, saved: history, missedStemTypeCounts: practiceTest?.missedStemTypeCounts,
  });
  const schedule = generateRemainingWeek(input.student, analytics, input.rules, input.studentName, { ...options, createdOn });
  return input.weeklySchedules.create({
    id: `${input.studentId}:${weekStartDate}`,
    studentId: input.studentId,
    weekStartDate,
    generatedAt: input.now().toISOString(),
    schedule,
    sourceSnapshotIds,
    generationInputs: {
      student: input.student,
      timezone: SCHEDULE_TIMEZONE,
      remainingDays: DAY_ORDER.slice(DAY_ORDER.indexOf(createdOn)),
      analytics,
      priorWeekPracticeTestReviewMinutes: options.priorWeekPracticeTestReviewMinutes,
      priorScheduleIds: history.map((record) => record.id),
      ...(practiceTest && { practiceTestResultId: practiceTest.id }),
    },
    policyVersion: SCHEDULING_POLICY_VERSION,
  });
}
