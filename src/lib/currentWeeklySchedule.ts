import { DAY_ORDER, generateWeek, type WeekShapeOptions } from "./engine";
import type { ApprovedPracticeTestResult } from "./practiceTestResult";
import { isHeldWeek, mayUploadForWeek, planCoveredWeekStart, planCoversWeek, type BillingRecord, type PlanStatus } from "./planStatus";
import { newestApprovedSnapshots, nextWeekOptions, performanceTrend } from "./nextWeekInputs";
import { isoDateInWeek, unscheduledDaySentence } from "./scheduleReasonText";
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
  timezone: string;
  now: () => Date;
  plan: PlanStatus;
  billingRecord: BillingRecord | null;
}

function localDateParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return { year: Number(value("year")), month: Number(value("month")), day: Number(value("day")) };
}

export function localDateInTimezone(now: Date, timezone: string) {
  const { year, month, day } = localDateParts(now, timezone);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

function mondayOf(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  const weekday = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() + (weekday === 0 ? -6 : 1 - weekday));
  return date.toISOString().slice(0, 10);
}

export function currentWeekInTimezone(now: Date, timezone: string) {
  return mondayOf(localDateInTimezone(now, timezone));
}

const SATURDAY_TO_NEXT_MONDAY_DAYS = 2;

export function uploadWeekOf(approvedAt: Date, timezone: string) {
  return mondayOf(isoDateInWeek(localDateInTimezone(approvedAt, timezone), SATURDAY_TO_NEXT_MONDAY_DAYS));
}

export function approvedForWeek<Approval extends { approvedAt: string }>(
  approvals: Approval[],
  weekStartDate: string,
  timezone: string,
) {
  return approvals.filter((approval) => uploadWeekOf(new Date(approval.approvedAt), timezone) === weekStartDate);
}

function approvedUpToWeek<Approval extends { approvedAt: string }>(
  approvals: Approval[],
  weekStartDate: string,
  timezone: string,
) {
  return approvals.filter((approval) => uploadWeekOf(new Date(approval.approvedAt), timezone) <= weekStartDate);
}

export const isUploadWeekend = (now: Date, timezone: string) => uploadWeekOf(now, timezone) !== currentWeekInTimezone(now, timezone);

export function nextWeekHasUpload(snapshots: ApprovedAnalyticsSnapshot[], now: Date, timezone: string) {
  const nextWeek = isoDateInWeek(currentWeekInTimezone(now, timezone), 7);
  return approvedForWeek(snapshots, nextWeek, timezone).length > 0;
}

export function showsUploadReminder(snapshots: ApprovedAnalyticsSnapshot[], now: Date, timezone: string) {
  return isUploadWeekend(now, timezone) && !nextWeekHasUpload(snapshots, now, timezone);
}

export function currentDayInTimezone(now: Date, timezone: string): DayOfWeek {
  const { year, month, day } = localDateParts(now, timezone);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return DAY_ORDER[dayOfWeek === 0 ? 6 : dayOfWeek - 1];
}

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
  const weekStartDate = currentWeekInTimezone(now, input.timezone);
  const nextWeekStartDate = isoDateInWeek(weekStartDate, 7);
  const existing = await input.weeklySchedules.findByStudentAndWeek(input.studentId, weekStartDate);
  const builtAhead = existing && currentWeekInTimezone(new Date(existing.generatedAt), input.timezone) < weekStartDate;
  const opens = existing
    ? !builtAhead || isHeldWeek(input.billingRecord, weekStartDate) || planCoveredWeekStart(input.plan, input.billingRecord, weekStartDate)
    : mayUploadForWeek(input.plan, weekStartDate);
  if (!opens) {
    const saved = isUploadWeekend(now, input.timezone) && await input.weeklySchedules.findByStudentAndWeek(input.studentId, nextWeekStartDate);
    return saved ? { kind: "next_week_preview", schedule: saved } : { kind: "plan_required" };
  }

  let eligibleSnapshots: Promise<ApprovedAnalyticsSnapshot[]> | undefined;
  const snapshots = () => (eligibleSnapshots ??= input.snapshots.listEligibleForStudent(input.studentId));
  const current = existing
    ?? await buildAndSaveWeek(input, await snapshots(), weekStartDate, currentDayInTimezone(now, input.timezone));
  if (current) await input.activityCheckIns.ensureForSchedule(current);

  const nextWeekAllowed = current
    ? planCoversWeek(input.plan, input.billingRecord, nextWeekStartDate)
    : mayUploadForWeek(input.plan, nextWeekStartDate);
  const nextWeek = isUploadWeekend(now, input.timezone) && nextWeekAllowed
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
  const [latestSnapshot] = newestApprovedSnapshots(approvedForWeek(eligibleSnapshots, weekStartDate, input.timezone));
  if (!latestSnapshot) return null;
  const { analytics, sourceSnapshotIds } = performanceTrend(
    approvedUpToWeek(eligibleSnapshots, weekStartDate, input.timezone), weekStartDate);
  const [practiceTest] = approvedForWeek(await input.practiceTestResults.listForStudent(input.studentId), weekStartDate, input.timezone)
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
      timezone: input.timezone,
      remainingDays: DAY_ORDER.slice(DAY_ORDER.indexOf(createdOn)),
      analytics,
      priorWeekPracticeTestReviewMinutes: options.priorWeekPracticeTestReviewMinutes,
      priorScheduleIds: history.map((record) => record.id),
      ...(practiceTest && { practiceTestResultId: practiceTest.id }),
    },
    policyVersion: SCHEDULING_POLICY_VERSION,
  });
}
