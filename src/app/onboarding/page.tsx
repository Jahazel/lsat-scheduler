import { redirect } from "next/navigation";
import { isAdminUser } from "@/lib/accessControl";
import { PageArrival } from "@/components/PagePlaceholder";
import { profileSaveStartsFreeWeek, startMissedFreeWeek } from "@/lib/freeWeek";
import { PLAN_CHOICE_PATHS } from "@/lib/planChoice";
import { readScanningOff } from "@/lib/scanSpending";
import { planChoiceStanding } from "@/lib/stripeCheckout";
import { dateInScheduleTimezone } from "@/lib/adminTestWorkspace";
import { enterOnboarding } from "@/lib/studentEntry";
import { upcomingTestMonths } from "@/lib/testMonthRepository";
import OnboardingWizard from "./OnboardingWizard";
import { PlanChoiceScreen, type PlanChoiceSearchParams } from "./PlanChoiceScreen";
import { createStudentProfile } from "./actions";

const CLIP_SIDEWAYS_SLIDE = "overflow-x-clip";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<PlanChoiceSearchParams> }) {
  const { session: { user }, student, clock } = await enterOnboarding();
  if (student) {
    const realNow = new Date();
    await startMissedFreeWeek(user.id, realNow);
    const standing = await planChoiceStanding(user.id, realNow);
    if (standing.kind !== "choose") redirect("/dashboard");
    if (standing.place !== "onboarding") redirect(PLAN_CHOICE_PATHS[standing.place]);
    return (
      <div className={CLIP_SIDEWAYS_SLIDE}>
        <PlanChoiceScreen place="onboarding" freeWeekEndsAt={null} realNow={realNow} searchParams={await searchParams} />
        <PageArrival page="Onboarding" />
      </div>
    );
  }

  const today = dateInScheduleTimezone(clock.now);
  return (
    <div className={CLIP_SIDEWAYS_SLIDE}>
      <OnboardingWizard
        accountId={user.id}
        firstName={user.name?.trim().split(/\s+/)[0] || "there"}
        today={today}
        goalTestDateOptions={await upcomingTestMonths(today)}
        scanningOff={(await readScanningOff(new Date())).analytics}
        admin={isAdminUser(user)}
        revealOpensThisWeek={isAdminUser(user) || await profileSaveStartsFreeWeek(user.id)}
        onSave={createStudentProfile}
      />
      <PageArrival page="Onboarding" />
    </div>
  );
}
