import { localDateInTimezone, showsUploadReminder } from "./currentWeeklySchedule";
import type { ApprovedAnalyticsSnapshot } from "./types";
import { oneLineDate } from "./planCard";
import { PLAN_PRICES, planPriceText, type PlanPrices } from "./planPrices";
import { PLAN_REFUSAL, planEndReason, type BillingRecord, type PlanStatus } from "./planStatus";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";

export type PlanNote = { lead: string; rest: string; action?: "update_card" | "pick_plan" };

const DAY_MS = 24 * 60 * 60 * 1000;
const FRIDAY_TO_FREE_WEEK_END_DAYS = 3;

const daysBetween = (fromIsoDate: string, toIsoDate: string) =>
  Math.round((Date.parse(toIsoDate) - Date.parse(fromIsoDate)) / DAY_MS);

function daysLeftInEndingFreeWeek(status: PlanStatus, realNow: Date) {
  if (status.kind !== "free_week") return null;
  const daysLeft = daysBetween(localDateInTimezone(realNow, SCHEDULE_TIMEZONE), localDateInTimezone(status.endsAt, SCHEDULE_TIMEZONE));
  return daysLeft >= 1 && daysLeft <= FRIDAY_TO_FREE_WEEK_END_DAYS ? daysLeft : null;
}

export function freeWeekEndingNote(
  status: PlanStatus, record: BillingRecord | null, realNow: Date, nextWeekSaved: boolean, prices: PlanPrices = PLAN_PRICES,
): PlanNote | null {
  const daysLeft = daysLeftInEndingFreeWeek(status, realNow);
  if (daysLeft === null || status.kind !== "free_week") return null;
  const sunday = daysLeft === 1;
  const lead = sunday ? "Your free week ends today." : "Your free week ends Sunday.";
  if (record && planEndReason(record)) return { lead, rest: "You won't be charged." };

  if (!record) return { lead, rest: "Pick a plan when it ends to keep getting new weekly schedules." };

  const text = planPriceText(prices);
  const [name, price] = record.plan === "weekly" ? ["Weekly", text.weekly] : ["Monthly", text.monthly];
  const starts = `Your ${name} plan starts ${sunday ? "tomorrow" : "Monday"} at ${price}.`;
  return { lead, rest: nextWeekSaved ? `${starts} Your plan for next week appears then.` : starts };
}

const LAPSED_LEADS: Record<Extract<PlanStatus, { kind: "lapsed" }>["reason"], string> = {
  cancelled: "Your plan has ended.",
  payment_failed: "Your payment didn't go through.",
  free_week_ended: "Your free week has ended.",
};

export function planProblemNote(status: PlanStatus): PlanNote | null {
  if (status.kind === "retrying") {
    return {
      lead: "Your last payment didn't go through.",
      rest: `Update your card by ${oneLineDate(status.lapsesAt)} to keep your plan.`,
      action: "update_card",
    };
  }
  if (status.kind !== "lapsed") return null;
  const lead = LAPSED_LEADS[status.reason];
  return { lead, rest: PLAN_REFUSAL, action: "pick_plan" };
}

export const hidesUploadReminder = (status: PlanStatus, record: BillingRecord | null, realNow: Date) =>
  status.kind === "lapsed" || (record !== null && planEndReason(record) !== null && daysLeftInEndingFreeWeek(status, realNow) !== null);

export const showsUploadCard = (
  status: PlanStatus, record: BillingRecord | null, snapshots: ApprovedAnalyticsSnapshot[], now: Date, realNow: Date,
) => !hidesUploadReminder(status, record, realNow) && showsUploadReminder(snapshots, now, SCHEDULE_TIMEZONE);
