import { localDateInTimezone, showsUploadReminder } from "./currentWeeklySchedule";
import type { ApprovedAnalyticsSnapshot } from "./types";
import { lastDayOfPeriodEndingAt, oneLineDate } from "./planCard";
import { isFreeWeekLastWeekend, PLAN_REFUSAL, type PlanStatus } from "./planStatus";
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

export function freeWeekEndingNote(status: PlanStatus, realNow: Date): PlanNote | null {
  if (status.kind !== "free_week") return null;
  if (!isFreeWeekLastWeekend(status, realNow)) {
    return { lead: `Your free week ends ${lastDayOfPeriodEndingAt(status.endsAt)}.`, rest: "You pick a plan on the last weekend." };
  }
  const lead = daysLeftInEndingFreeWeek(status, realNow) === 1 ? "Your free week ends today." : "Your free week ends Sunday.";
  return { lead, rest: "Pick a plan to get next week's weekly schedule.", action: "pick_plan" };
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

export const showsUploadCard = (status: PlanStatus, snapshots: ApprovedAnalyticsSnapshot[], now: Date) =>
  status.kind !== "lapsed" && showsUploadReminder(snapshots, now, SCHEDULE_TIMEZONE);
