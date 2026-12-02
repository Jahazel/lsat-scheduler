import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadAccountPlan } from "./billingRepository";
import { startMissedFreeWeek } from "./freeWeek";
import { studentSideClock } from "./studentClock";
import { findStudentByAccountId } from "./studentRepository";

export async function enterStudentPage({ noPlan }: { noPlan: "onboarding" | "allow" }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const [student, loadedPlan, clock] = await Promise.all([
    findStudentByAccountId(session.user.id),
    loadAccountPlan(session.user.id),
    studentSideClock(session.user),
  ]);
  if (!student) redirect("/onboarding");
  const plan = loadedPlan.status.kind === "no_plan" && await startMissedFreeWeek(session.user.id, new Date())
    ? await loadAccountPlan(session.user.id)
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
