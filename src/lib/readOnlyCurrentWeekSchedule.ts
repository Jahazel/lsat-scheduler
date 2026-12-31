import { approvedForWeek, isUploadWeekend } from "./currentWeeklySchedule";
import { addDays, currentWeekOf } from "./scheduleDates";
import type { ActivityCheckIn, ApprovedAnalyticsSnapshot, PersistedWeeklySchedule } from "./types";

interface ReadOnlyCurrentWeekRepositories {
  snapshots: {
    listEligibleForStudent(studentId: string): Promise<ApprovedAnalyticsSnapshot[]>;
  };
  weeklySchedules: {
    findByStudentAndWeek(studentId: string, weekStartDate: string): Promise<PersistedWeeklySchedule | null>;
  };
  activityCheckIns: {
    listForSchedule(scheduleId: string): Promise<ActivityCheckIn[]>;
  };
}

interface LoadReadOnlyCurrentWeekInput extends ReadOnlyCurrentWeekRepositories {
  studentId: string;
  now: () => Date;
}

export type ReadOnlyCurrentWeekResult =
  | { kind: "schedule"; schedule: PersistedWeeklySchedule; checkIns: ActivityCheckIn[] }
  | { kind: "next_week_preview"; weekStartDate: string }
  | { kind: "next_week_upload_confirmed"; weekStartDate: string }
  | { kind: "analytics_required" }
  | { kind: "schedule_not_created" };

// This read boundary intentionally has no create or save methods. Admin
// oversight can only show the same records already persisted for the student.
export async function loadReadOnlyCurrentWeek(input: LoadReadOnlyCurrentWeekInput): Promise<ReadOnlyCurrentWeekResult> {
  const weekStartDate = currentWeekOf(input.now());
  const schedule = await input.weeklySchedules.findByStudentAndWeek(input.studentId, weekStartDate);
  if (schedule) {
    return {
      kind: "schedule",
      schedule,
      checkIns: await input.activityCheckIns.listForSchedule(schedule.id),
    };
  }

  const snapshots = await input.snapshots.listEligibleForStudent(input.studentId);
  if (approvedForWeek(snapshots, weekStartDate).length > 0) return { kind: "schedule_not_created" };

  const uploadWeekend = isUploadWeekend(input.now());
  const nextWeekStartDate = addDays(weekStartDate, 7);
  if (uploadWeekend && await input.weeklySchedules.findByStudentAndWeek(input.studentId, nextWeekStartDate)) {
    return { kind: "next_week_preview", weekStartDate: nextWeekStartDate };
  }
  if (uploadWeekend && approvedForWeek(snapshots, nextWeekStartDate).length > 0) {
    return { kind: "next_week_upload_confirmed", weekStartDate: nextWeekStartDate };
  }
  return { kind: "analytics_required" };
}
