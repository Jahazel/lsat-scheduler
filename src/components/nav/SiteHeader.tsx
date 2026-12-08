import { isAdminUser } from "@/lib/accessControl";
import { dateInScheduleTimezone } from "@/lib/adminTestWorkspace";
import { MAX_AHEAD_DAYS, addDays, mondayOf } from "@/lib/walkthrough";
import { listScheduledWeeksForAccount } from "@/lib/weeklyScheduleRepository";
import { enterStudentRequest } from "@/lib/studentEntry";
import { SignOutButton, SignOutForm } from "@/components/SignOutForm";
import { TAP_AREA } from "@/components/ui/classes";
import { initialsFor, loadStudentNavState } from "@/lib/studentNav";
import AdminNav from "./AdminNav";
import StudentNav, { StudentTabBar } from "./StudentNav";
import { logOut } from "./actions";
import SignedOutTopBar from "./SignedOutTopBar";
import { TopBarStepCount } from "@/app/onboarding/StepCount";
import { BAR, HEADER, Logo } from "./shared";

function LogOutButton() {
  return (
    <SignOutForm action={logOut}>
      <SignOutButton variant="text" size="md" className={TAP_AREA}>Log out</SignOutButton>
    </SignOutForm>
  );
}

export default async function SiteHeader() {
  const entry = await enterStudentRequest();
  if (!entry) {
    return <SignedOutTopBar />;
  }

  const { user, clock } = entry;
  const state = await loadStudentNavState(entry.student, clock.now);
  if (isAdminUser(user)) {
    const today = dateInScheduleTimezone(clock.now);
    const walkthrough = entry.isVerifiedAdmin ? {
      today, realDate: dateInScheduleTimezone(clock.real), simulated: clock.simulated,
      scheduledWeeks: await listScheduledWeeksForAccount(entry.accountId, mondayOf(today), addDays(today, MAX_AHEAD_DAYS)),
    } : undefined;
    return (
      <AdminNav
        walkthrough={walkthrough}
        name={user.name?.trim() || null}
        initials={initialsFor(user.name, user.email)}
        email={user.email ?? ""}
        countdownLabel={state?.countdownLabel ?? null}
        isTestDay={state?.isTestDay ?? false}
        uploadNeeded={state?.uploadNeeded ?? false}
        logOut={logOut}
      />
    );
  }

  if (!state || (await entry.plan()).status.kind === "no_plan") {
    return (
      <header data-site-header="workspace" className={HEADER}>
        <div className={BAR}>
          <div className="flex min-w-0 items-center gap-4">
            <Logo href="/" form="mark-below-md" />
            <TopBarStepCount first={state ? "plan" : "goal"} />
          </div>
          <div data-page-fade>
            <LogOutButton />
          </div>
        </div>
      </header>
    );
  }

  return (
    <>
      <header data-site-header="workspace" className={HEADER}>
        <StudentNav
          name={user.name?.trim() || null}
          initials={initialsFor(user.name, user.email)}
          email={user.email ?? ""}
          countdownLabel={state.countdownLabel}
          isTestDay={state.isTestDay}
          uploadNeeded={state.uploadNeeded}
          logOut={logOut}
        />
      </header>
      <StudentTabBar uploadNeeded={state.uploadNeeded} />
    </>
  );
}
