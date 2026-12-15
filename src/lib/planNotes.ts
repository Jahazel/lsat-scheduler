import { localDateInTimezone, showsUploadReminder } from "./currentWeeklySchedule";
import type { ApprovedAnalyticsSnapshot } from "./types";
import { oneLineDate } from "./planCard";
import { PLAN_PRICES, planNameAndPrice, type PlanPrices } from "./planPrices";
import { PLAN_REFUSAL, type PlanStatus } from "./planStatus";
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
  status: PlanStatus, realNow: Date, nextWeekSaved: boolean, prices: PlanPrices = PLAN_PRICES,
): PlanNote | null {
  const daysLeft = daysLeftInEndingFreeWeek(status, realNow);
  if (daysLeft === null || status.kind !== "free_week") return null;
  const sunday = daysLeft === 1;
  const lead = sunday ? "Your free week ends today." : "Your free week ends Sunday.";
  if (status.ending) return { lead, rest: "You won't be charged." };

  const { name, price } = planNameAndPrice(status.plan, prices);
  const starts = `Your ${name} plan starts ${sunday ? "tomorrow" : "Monday"} at ${price}.`;
  return { lead, rest: nextWeekSaved ? `${starts} Your plan for next week appears then.` : starts };
}

export function planProblemNote(status: PlanStatus): PlanNote | null {
  if (status.kind === "retrying") {
    return {
      lead: "Your last payment didn't go through.",
      rest: `Update your card by ${oneLineDate(status.lapsesAt)} to keep your plan.`,
      action: "update_card",
    };
  }
  if (status.kind !== "lapsed") return null;
  const lead = status.reason === "cancelled" ? "Your plan has ended." : "Your payment didn't go through.";
  return { lead, rest: PLAN_REFUSAL, action: "pick_plan" };
}

export const hidesUploadReminder = (status: PlanStatus, realNow: Date) =>
  status.kind === "lapsed" || (status.kind === "free_week" && status.ending && daysLeftInEndingFreeWeek(status, realNow) !== null);

export const showsUploadCard = (status: PlanStatus, snapshots: ApprovedAnalyticsSnapshot[], now: Date, realNow: Date) =>
  !hidesUploadReminder(status, realNow) && showsUploadReminder(snapshots, now, SCHEDULE_TIMEZONE);
