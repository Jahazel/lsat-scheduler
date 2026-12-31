import { addDays, dateInScheduleTimezone } from "./scheduleDates";
import { planPriceText, type PlanPrices } from "./planPrices";

export const PLAN_NAMES = ["weekly", "monthly"] as const;
export type PlanName = (typeof PLAN_NAMES)[number];

export const isPlanName = (value: unknown): value is PlanName => PLAN_NAMES.includes(value as PlanName);

export const PLAN_TERMS = "Cancel anytime. You keep access until your paid week or month ends. No refunds for unused time.";

export type PlanChoicePlace = "onboarding" | "weekly_upload";

export const PLAN_CHOICE_PATHS: Record<PlanChoicePlace, string> = { onboarding: "/onboarding", weekly_upload: "/dashboard/upload" };

export type PlanOption = { name: string; price: string; per: string; every: string; saving: string | null };

export type PlanChoiceOffer = {
  plans: Record<PlanName, PlanOption>;
  freeWeek: { endsLong: string } | null;
  renews: Record<PlanName, string>;
};

const shortDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const isoDay = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`);

/** Stripe counts the month in UTC from the moment of payment, and uses the month's last day when that day does not exist: https://docs.stripe.com/billing/subscriptions/billing-cycle */
function stripeMonthlyRenewal(paidAt: Date) {
  const renewal = new Date(paidAt);
  renewal.setUTCMonth(paidAt.getUTCMonth() + 1);
  if (renewal.getUTCDate() !== paidAt.getUTCDate()) renewal.setUTCDate(0);
  return renewal;
}

export function planChoiceOffer(prices: PlanPrices, freeWeekEndsAt: Date | null, realNow: Date): PlanChoiceOffer {
  const text = planPriceText(prices);
  const today = dateInScheduleTimezone(realNow);
  const freeWeekEnd = freeWeekEndsAt ? dateInScheduleTimezone(freeWeekEndsAt) : null;
  return {
    plans: {
      weekly: { name: "Weekly", price: text.weekly, per: "a week", every: "each week", saving: null },
      monthly: { name: "Monthly", price: text.monthly, per: "a month", every: "each month", saving: text.monthlySaving },
    },
    freeWeek: freeWeekEnd ? { endsLong: longDate.format(isoDay(addDays(freeWeekEnd, -1))) } : null,
    renews: {
      weekly: shortDate.format(isoDay(addDays(today, 7))),
      monthly: shortDate.format(isoDay(dateInScheduleTimezone(stripeMonthlyRenewal(realNow)))),
    },
  };
}
