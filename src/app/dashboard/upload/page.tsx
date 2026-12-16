import { redirect } from "next/navigation";
import { listApprovedAnalyticsSnapshots } from "@/lib/analyticsSnapshotRepository";
import { planChoicePlace } from "@/lib/planStatus";
import { readScanningOff } from "@/lib/scanSpending";
import { enterStudentPage } from "@/lib/studentEntry";
import type { Student } from "@/lib/types";
import { listWeeklySchedulesForStudent } from "@/lib/weeklyScheduleRepository";
import { openWeeklyUpload } from "@/lib/weeklyUpload";
import { PageCue } from "@/components/SiteMotion";
import { PageArrival } from "@/components/PagePlaceholder";
import { PlanChoiceScreen, type PlanChoiceSearchParams } from "@/app/onboarding/PlanChoiceScreen";
import { confirmWeeklyUpload } from "./actions";
import WeeklyUploadFlow from "./WeeklyUploadFlow";

export default async function WeeklyUploadPage({ searchParams }: { searchParams: Promise<PlanChoiceSearchParams> }) {
  const { student: doc, plan: { status }, clock } = await enterStudentPage({ noPlan: "onboarding" });
  if (planChoicePlace(status, clock.now) === "weekly_upload") {
    return (
      <div data-page-fade>
        <PageCue page="this-week" />
        <PageArrival page="Weekly upload" look="fade" />
        <PlanChoiceScreen place="weekly_upload" freeWeekEndsAt={status.kind === "free_week" ? status.endsAt : null}
          realNow={clock.real} searchParams={await searchParams} />
      </div>
    );
  }

  const student: Student = {
    currentScore: doc.currentScore,
    goalScore: doc.goalScore,
    dailyCapacityMinutes: doc.dailyCapacityMinutes,
    preferredPracticeTestDay: doc.preferredPracticeTestDay,
    accommodationMultiplier: doc.accommodationMultiplier,
    goalTestDate: doc.goalTestDate,
  };
  const [schedules, snapshots] = await Promise.all([
    listWeeklySchedulesForStudent(doc.id),
    listApprovedAnalyticsSnapshots(doc.id),
  ]);
  const basis = openWeeklyUpload({ clock, student, schedules, snapshots });
  if (!basis) redirect("/dashboard");

  return (
    <div data-page-fade>
      <PageCue page="this-week" />
      <PageArrival page="Weekly upload" look="fade" />
      <WeeklyUploadFlow basis={basis} initialScore={doc.currentScore} scanningOff={await readScanningOff(clock.real)} confirm={confirmWeeklyUpload} />
    </div>
  );
}
