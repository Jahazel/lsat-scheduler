import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadAccountPlan } from "./billingRepository";
import { startMissedFreeWeek } from "./freeWeek";
import { mayStartWeeklyUpload, type AccountPlan } from "./planStatus";
import { isAdminUser } from "./accessControl";
import { clockForVerifiedUser } from "./adminTestWorkspace";
import { postgresAdminClock, studentSideClock } from "./studentClock";
import { findStudentByAccountId } from "./studentRepository";

export async function enterStudentPage({ noPlan }: { noPlan: "onboarding" | "allow" }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const real = new Date();
  const [student, loadedPlan, clock] = await Promise.all([
    findStudentByAccountId(session.user.id),
    loadAccountPlan(session.user.id, real),
    studentSideClock(session.user, real),
  ]);
  if (!student) redirect("/onboarding");
  const plan = loadedPlan.status.kind === "no_plan" && await startMissedFreeWeek(session.user.id, clock.real)
    ? await loadAccountPlan(session.user.id, clock.real)
    : loadedPlan;
  if (noPlan === "onboarding" && plan.status.kind === "no_plan") redirect("/onboarding");
  return { session, student, plan, clock };
}

export async function enterOnboarding() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const [student, clock] = await Promise.all([
    findStudentByAccountId(session.user.id),
    studentSideClock(session.user),
  ]);
  return { session, student, clock };
}

export async function enterStudentRequest() {
  const session = await auth();
  const user = session?.user;
  const accountId = user?.id;
  if (!user || !accountId) return null;
  const [student, account] = await Promise.all([
    findStudentByAccountId(accountId),
    isAdminUser(user) ? postgresAdminClock.findUser(accountId) : null,
  ]);
  const clock = clockForVerifiedUser(account, new Date());
  let loadedPlan: Promise<AccountPlan> | undefined;
  const plan = () => (loadedPlan ??= loadAccountPlan(accountId, clock.real));
  return {
    user,
    accountId,
    student,
    clock,
    isVerifiedAdmin: isAdminUser(account),
    plan,
    mayStartUpload: async () => mayStartWeeklyUpload((await plan()).status, clock.now),
  };
}
