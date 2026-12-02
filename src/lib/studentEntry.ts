import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadAccountPlan } from "./billingRepository";
import { studentSideClock } from "./studentClock";
import { findStudentByAccountId } from "./studentRepository";

/**
 * Sends a signed-out visitor to `/login`, and an Account with no Student to `/onboarding`.
 * With `noPlan: "onboarding"`, a Student with no plan goes to `/onboarding` too.
 */
export async function enterStudentPage({ noPlan }: { noPlan: "onboarding" | "allow" }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const [student, plan, clock] = await Promise.all([
    findStudentByAccountId(session.user.id),
    loadAccountPlan(session.user.id),
    studentSideClock(session.user),
  ]);
  if (!student) redirect("/onboarding");
  if (noPlan === "onboarding" && plan.status.kind === "no_plan") redirect("/onboarding");
  return { session, user: session.user, student, plan, clock };
}

/** Sends a signed-out visitor to `/login`; `student` is null until onboarding creates one. */
export async function enterOnboarding() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const [student, clock] = await Promise.all([
    findStudentByAccountId(session.user.id),
    studentSideClock(session.user),
  ]);
  return { user: session.user, student, clock };
}
