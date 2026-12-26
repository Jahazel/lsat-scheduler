import { findAccountByEmail } from "../../../../src/lib/accountRepository";
import { createApprovedAnalyticsSnapshot } from "../../../../src/lib/analyticsSnapshotRepository";
import { prepareApprovedSnapshot } from "../../../../src/lib/analyticsSnapshots";
import { loadAccountPlans } from "../../../../src/lib/billingRepository";
import { currentWeekInTimezone, loadOrGenerateCurrentWeek } from "../../../../src/lib/currentWeeklySchedule";
import { mockRules } from "../../../../src/lib/mockData";
import { closePostgresDatabase } from "../../../../src/lib/postgres";
import { SCHEDULE_TIMEZONE } from "../../../../src/lib/scheduleTimezone";
import { findStudentByAccountId } from "../../../../src/lib/studentRepository";
import { postgresCurrentWeekRepositories } from "../../../../src/lib/weeklyScheduleRepository";

/** Saves typed analytics and builds this week's schedule as if the student had done both on Monday, so every day has its work. */
export async function seedWeek(email: string) {
  try {
    const account = await findAccountByEmail(email);
    const student = account && await findStudentByAccountId(account.id);
    if (!student) throw new Error(`No onboarded student for ${email}. Seed one first.`);
    const weekStartDate = currentWeekInTimezone(new Date(), SCHEDULE_TIMEZONE);
    const monday = new Date(`${weekStartDate}T18:00:00Z`);
    const minutesBefore = (minutes: number) => new Date(monday.getTime() - minutes * 60_000).toISOString();
    await createApprovedAnalyticsSnapshot(student.id, prepareApprovedSnapshot({
      lrAccuracyByType: { Strengthen: 0.6, Weaken: 0.5 }, lrTopPriorityLogicTypes: [], rcAccuracyByType: { Law: 0.6, Art: 0.5 },
      extraction: { source: "manual_entry", extractedAt: minutesBefore(5) },
      confirmation: { extractedValuesMatch: true, isLatestAnalytics: true, confirmedAt: minutesBefore(1) },
    }, monday), student.currentScore);
    const plan = (await loadAccountPlans([account.id], new Date())).get(account.id);
    if (!plan) throw new Error(`${email} has no plan, so the app builds no week.`);
    const { kind } = await loadOrGenerateCurrentWeek({
      ...postgresCurrentWeekRepositories, studentId: student.id, student, studentName: account.name ?? email,
      rules: mockRules, timezone: SCHEDULE_TIMEZONE, now: () => monday, plan,
    });
    if (kind !== "schedule") throw new Error(`The app built no week for ${email}: ${kind}.`);
    return { email, weekStartDate };
  } finally {
    await closePostgresDatabase();
  }
}
