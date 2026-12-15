import { currentWeekInTimezone, localDateInTimezone } from "./currentWeeklySchedule";
import type { PlanChoicePlace } from "./planChoice";
import { isoDateInWeek } from "./scheduleReasonText";
import type { billingRecords } from "./postgresSchema";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";
import { firstChargeFailed, givesNoWeeklySchedules } from "./stripeStatus";

type BillingRow = typeof billingRecords.$inferSelect;
type PlanName = BillingRow["plan"];

export type BillingRecord = Pick<BillingRow,
  "plan" | "stripeStatus" | "freeWeekEndsAt" | "paidPeriodEndsAt" | "firstChargeSucceeded" | "renewalFailedAt" | "cancelAtPeriodEnd" | "cancellationReason">;

type EndReason = "payment_failed" | "cancelled";

export type PlanStatus =
  | { kind: "admin" }
  | { kind: "no_plan" }
  | { kind: "free_week"; plan: PlanName; endsAt: Date; ending: boolean }
  | { kind: "paid"; plan: PlanName; ending: boolean; paidUntil: Date | null }
  | { kind: "retrying"; plan: PlanName; lapsesAt: Date }
  | { kind: "lapsed"; reason: EndReason };

const RETRYING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function planEndReason(record: BillingRecord): EndReason | null {
  if (record.cancelAtPeriodEnd) return "cancelled";
  if (!givesNoWeeklySchedules(record.stripeStatus)) return null;
  return record.cancellationReason === "cancellation_requested" ? "cancelled" : "payment_failed";
}

export const PLAN_REFUSAL = "Pick a plan to get new weekly schedules.";

export function planStatus(role: string, record: BillingRecord | null, realNow: Date): PlanStatus {
  if (role === "admin") return { kind: "admin" };
  if (!record) return { kind: "no_plan" };
  const { plan, stripeStatus } = record;
  const endReason = planEndReason(record);
  const lapsed = { kind: "lapsed", reason: endReason ?? "payment_failed" } as const;
  const ending = endReason !== null;
  const paidUntil = record.paidPeriodEndsAt && realNow < record.paidPeriodEndsAt ? record.paidPeriodEndsAt : null;
  const paid = { kind: "paid", plan, ending, paidUntil } as const;

  if (!record.firstChargeSucceeded) {
    if (record.freeWeekEndsAt && realNow < record.freeWeekEndsAt) return { kind: "free_week", plan, endsAt: record.freeWeekEndsAt, ending };
    return firstChargeFailed(stripeStatus) || endReason === "cancelled" ? lapsed : paid;
  }

  if (givesNoWeeklySchedules(stripeStatus)) {
    return paidUntil ? paid : lapsed;
  }
  if (record.renewalFailedAt && stripeStatus === "past_due") {
    const lapsesAt = new Date(record.renewalFailedAt.getTime() + RETRYING_DAYS * DAY_MS);
    return realNow < lapsesAt ? { kind: "retrying", plan, lapsesAt } : lapsed;
  }
  return paid;
}

const PLAN_STATUS_LABELS: Record<PlanStatus["kind"], string> = {
  admin: "Admin",
  no_plan: "No plan",
  free_week: "Free week",
  paid: "Paid",
  retrying: "Retrying",
  lapsed: "Lapsed",
};

export function planStatusLabel(status: Pick<PlanStatus, "kind">) {
  return PLAN_STATUS_LABELS[status.kind];
}

export function mayStartWeeklyUpload(status: PlanStatus) {
  return status.kind !== "no_plan" && status.kind !== "lapsed";
}

export function planChoicePlace(status: PlanStatus): PlanChoicePlace | null {
  if (status.kind === "no_plan") return "onboarding";
  if (status.kind === "lapsed") return "weekly_upload";
  return null;
}

export const deletionEndsPlan = (status: PlanStatus) =>
  status.kind === "free_week" || status.kind === "paid" || status.kind === "retrying";

export function isHeldWeek(record: Pick<BillingRecord, "freeWeekEndsAt" | "firstChargeSucceeded"> | null, weekStartDate: string) {
  if (!record?.freeWeekEndsAt || record.firstChargeSucceeded) return false;
  return weekStartDate === localDateInTimezone(record.freeWeekEndsAt, SCHEDULE_TIMEZONE);
}

export function freeWeekEnd(onboardingFinishedAt: Date) {
  const firstFullWeek = isoDateInWeek(currentWeekInTimezone(onboardingFinishedAt, SCHEDULE_TIMEZONE), 7);
  return midnightInScheduleTimezone(isoDateInWeek(firstFullWeek, 7));
}

const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: SCHEDULE_TIMEZONE, timeZoneName: "longOffset" });

function offsetMs(at: number) {
  const name = offsetFormat.formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
}

export function midnightInScheduleTimezone(isoDate: string) {
  const wall = Date.parse(`${isoDate}T00:00:00.000Z`);
  const guess = wall - offsetMs(wall);
  return new Date(wall - offsetMs(guess));
}
