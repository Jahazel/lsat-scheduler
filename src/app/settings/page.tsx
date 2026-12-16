import { PageArrival } from "@/components/PagePlaceholder";
import { dateInScheduleTimezone } from "@/lib/adminTestWorkspace";
import { enterStudentPage } from "@/lib/studentEntry";
import { findOfficialAttempts } from "@/lib/studentRepository";
import { upcomingTestMonths } from "@/lib/testMonthRepository";
import { saveStudySettings } from "./actions";
import { StudySettingsForm } from "./StudySettingsForm";

export default async function StudySettingsPage() {
  const { session: { user }, student, clock } = await enterStudentPage({ noPlan: "onboarding" });
  const today = dateInScheduleTimezone(clock.now);

  return (
    <div className="min-h-screen bg-vellum">
      <PageArrival page="Study settings" look="fade" />
      <StudySettingsForm
        currentScore={student.currentScore}
        saved={{
          goalScore: student.goalScore,
          goalTestDate: student.goalTestDate,
          accommodationMultiplier: student.accommodationMultiplier,
          dailyCapacityMinutes: student.dailyCapacityMinutes,
          preferredPracticeTestDay: student.preferredPracticeTestDay,
          officialAttempts: await findOfficialAttempts(user.id),
        }}
        today={today}
        goalTestDateOptions={await upcomingTestMonths(today)}
        onSave={saveStudySettings}
      />
    </div>
  );
}
