import type { PlanStatus } from "./planStatus";
import { PLAN_PRICES, planNameAndPrice, type PlanPrices } from "./planPrices";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";

export type PlanCardFacts = {
  status: "Free week" | "Active" | "Cancelled" | "Retrying" | "Lapsed";
  tone: "info" | "warning";
  plan: { name: string; price: string; per: string } | null;
  nextDate: { label: string; date: string } | null;
  note: string | null;
  action: "manage" | "pick";
};

const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: SCHEDULE_TIMEZONE, weekday: "short", month: "short", day: "numeric" });

export const oneLineDate = (at: Date) => shortDate.format(at).replaceAll(" ", "\u00a0");

const lastDayOfPeriodEndingAt = (at: Date) => oneLineDate(new Date(at.getTime() - 1));

const WONT_RENEW = "It won't renew.";

/** The Account Plan card for a student, or null for an admin or a student who has not picked a plan yet. */
export function planCardFacts(status: PlanStatus, prices: PlanPrices = PLAN_PRICES): PlanCardFacts | null {
  if (status.kind === "admin" || status.kind === "no_plan") return null;
  if (status.kind === "lapsed") {
    return { status: "Lapsed", tone: "warning", plan: null, nextDate: null, note: "Pick a plan to get new weekly schedules.", action: "pick" };
  }
  const facts = { tone: "info", plan: planNameAndPrice(status.plan, prices), action: "manage" } as const;

  if (status.kind === "retrying") {
    return { ...facts, status: "Retrying", tone: "warning", nextDate: { label: "Update card by", date: oneLineDate(status.lapsesAt) }, note: "Payment failed." };
  }
  if (status.kind === "free_week") {
    return status.ending
      ? { ...facts, status: "Cancelled", nextDate: { label: "Ends", date: lastDayOfPeriodEndingAt(status.endsAt) }, note: WONT_RENEW }
      : { ...facts, status: "Free week", nextDate: { label: "First charge", date: oneLineDate(status.endsAt) }, note: `Free week ends ${lastDayOfPeriodEndingAt(status.endsAt)}.` };
  }
  const { paidUntil } = status;
  return status.ending
    ? { ...facts, status: "Cancelled", nextDate: paidUntil && { label: "Ends", date: lastDayOfPeriodEndingAt(paidUntil) }, note: WONT_RENEW }
    : { ...facts, status: "Active", nextDate: paidUntil && { label: "Renews", date: oneLineDate(paidUntil) }, note: null };
}
