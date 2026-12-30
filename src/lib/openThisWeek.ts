import { postgresActivityCheckIns } from "./activityCheckInRepository";
import type { StudentClock } from "./adminTestWorkspace";
import { loadOrGenerateCurrentWeek } from "./currentWeeklySchedule";
import { mockRules } from "./mockData";
import type { PlanStatus } from "./planStatus";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";
import type { PersistedStudent } from "./studentRepository";
import type { Student } from "./types";
import { postgresCurrentWeekRepositories } from "./weeklyScheduleRepository";

export function studySettings(saved: PersistedStudent): Student {
  return {
    currentScore: saved.currentScore,
    goalScore: saved.goalScore,
    dailyCapacityMinutes: saved.dailyCapacityMinutes,
    preferredPracticeTestDay: saved.preferredPracticeTestDay,
    accommodationMultiplier: saved.accommodationMultiplier,
    goalTestDate: saved.goalTestDate,
  };
}

export function openThisWeek({ student, studentName, plan, clock }: {
  student: PersistedStudent;
  studentName: string;
  plan: PlanStatus;
  clock: StudentClock;
}) {
  return loadOrGenerateCurrentWeek({
    ...postgresCurrentWeekRepositories,
    activityCheckIns: {
      ensureForSchedule: (schedule) => postgresActivityCheckIns.ensureForSchedule(
        schedule, clock.simulated ? new Date(schedule.generatedAt) : undefined,
      ),
    },
    studentId: student.id,
    student: studySettings(student),
    studentName,
    rules: mockRules,
    timezone: SCHEDULE_TIMEZONE,
    now: () => clock.now,
    plan,
  });
}
