import { postgresActivityCheckIns } from "./activityCheckInRepository";
import { listApprovedAnalyticsSnapshots, listStudentIdsWithApprovedAnalytics } from "./analyticsSnapshotRepository";
import { loadAccountPlan, loadAccountPlans } from "./billingRepository";
import { currentWeekOf } from "./scheduleDates";
import { planTag } from "./planStatus";
import { loadPastWeeks } from "./pastWeeks";
import { loadReadOnlyCurrentWeek } from "./readOnlyCurrentWeekSchedule";
import type { StudentRow } from "./studentList";
import { findStudentWithJoinDate, listStudentsWithOwners } from "./studentRepository";
import type { DayOfWeek } from "./types";
import { uploadHistory } from "./uploadHistory";
import { listStudentIdsWithScheduleForWeek, postgresCurrentWeekRepositories } from "./weeklyScheduleRepository";
import { listPracticeTestsWithMisses } from "./weeklyUploadRepository";

const weeklyMinutes = (daily: Record<DayOfWeek, number>) => Object.values(daily).reduce((sum, minutes) => sum + minutes, 0);

/** Admin-only. Returns null for an invalid ID, a missing student, or an Admin-owned student. */
export async function loadStudentView(id: string, now: Date, requestedPastWeek?: string) {
  const record = await findStudentWithJoinDate(id);
  if (!record) return null;
  const thisWeekStart = currentWeekOf(now);
  const [plan, snapshots, practiceTests] = await Promise.all([
    loadAccountPlan(record.userId, now),
    listApprovedAnalyticsSnapshots(record.id),
    listPracticeTestsWithMisses(record.id),
  ]);
  const [pastWeeks, thisWeek] = await Promise.all([
    loadPastWeeks({ studentId: record.id, thisWeekStart, requestedWeek: requestedPastWeek }),
    loadReadOnlyCurrentWeek({
      ...postgresCurrentWeekRepositories,
      activityCheckIns: postgresActivityCheckIns,
      studentId: record.id,
      now: () => now,
    }),
  ]);
  return {
    student: { ...record, weeklyMinutes: weeklyMinutes(record.dailyCapacityMinutes) },
    plan: planTag(plan),
    needsAnalytics: snapshots.length === 0,
    thisWeek,
    pastWeeks,
    uploads: uploadHistory(snapshots, practiceTests),
  };
}

/** Admin-only. Excludes Admin-owned students. */
export async function listStudentRows(now: Date): Promise<StudentRow[]> {
  const week = currentWeekOf(now);
  const [students, withAnalytics, withThisWeek] = await Promise.all([
    listStudentsWithOwners(),
    listStudentIdsWithApprovedAnalytics(),
    listStudentIdsWithScheduleForWeek(week),
  ]);
  const analytics = new Set(withAnalytics);
  const thisWeek = new Set(withThisWeek);
  const plans = await loadAccountPlans(students.map((student) => student.userId), now);
  return students.map((student) => {
    const plan = plans.get(student.userId);
    return {
      id: student.id,
      name: student.name,
      email: student.email,
      plan: plan ? planTag(plan) : { kind: "no_plan" },
      needsAnalytics: !analytics.has(student.id),
      thisWeek: thisWeek.has(student.id) ? "ready" : "none",
      weeklyMinutes: weeklyMinutes(student.dailyCapacityMinutes),
      goalTestDate: student.goalTestDate,
      joinedAt: student.joinedAt,
    };
  });
}
