import { currentWeekInTimezone, localDateInTimezone, uploadWeekOf } from "./currentWeeklySchedule";
import type { PlanChoicePlace } from "./planChoice";
import { isoDateInWeek } from "./scheduleReasonText";
import type { billingRecords, freeWeeks } from "./postgresSchema";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";
import { firstChargeFailed, givesNoWeeklySchedules } from "./stripeStatus";

type BillingRow = typeof billingRecords.$inferSelect;
type PlanName = BillingRow["plan"];

export type BillingRecord = Pick<BillingRow,
  "plan" | "stripeStatus" | "freeWeekEndsAt" | "paidPeriodEndsAt" | "firstChargeSucceeded" | "renewalFailedAt" | "cancelAtPeriodEnd" | "cancellationReason">;

export type FreeWeek = Pick<typeof freeWeeks.$inferSelect, "endsAt">;

type EndReason = "payment_failed" | "cancelled" | "free_week_ended";

export type PlanStatus =
  | { kind: "admin" }
  | { kind: "no_plan" }
  | { kind: "free_week"; endsAt: Date; cardOnFile: boolean }
  | { kind: "paid"; plan: PlanName }
  | { kind: "retrying"; plan: PlanName; lapsesAt: Date }
  | { kind: "lapsed"; reason: EndReason };

const RETRYING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function planEndReason(record: BillingRecord): Exclude<EndReason, "free_week_ended"> | null {
  if (record.cancelAtPeriodEnd) return "cancelled";
  if (!givesNoWeeklySchedules(record.stripeStatus)) return null;
  return record.cancellationReason === "cancellation_requested" ? "cancelled" : "payment_failed";
}

export const PLAN_REFUSAL = "Pick a plan to get new weekly schedules.";

export function planStatus(role: string, freeWeek: FreeWeek | null, record: BillingRecord | null, realNow: Date): PlanStatus {
  if (role === "admin") return { kind: "admin" };
  const billing = record && billingStatus(record, realNow);
  if (billing && billing.kind !== "lapsed") return billing;
  if (freeWeek && realNow < freeWeek.endsAt) return { kind: "free_week", endsAt: freeWeek.endsAt, cardOnFile: false };
  if (billing) return billing;
  return freeWeek ? { kind: "lapsed", reason: "free_week_ended" } : { kind: "no_plan" };
}

function billingStatus(record: BillingRecord, realNow: Date): PlanStatus {
  const { plan, stripeStatus } = record;
  const endReason = planEndReason(record);
  const lapsed = { kind: "lapsed", reason: endReason ?? "payment_failed" } as const;

  if (!record.firstChargeSucceeded) {
    if (record.freeWeekEndsAt && realNow < record.freeWeekEndsAt) return { kind: "free_week", endsAt: record.freeWeekEndsAt, cardOnFile: true };
    return firstChargeFailed(stripeStatus) || endReason === "cancelled" ? lapsed : { kind: "paid", plan };
  }

  if (givesNoWeeklySchedules(stripeStatus)) {
    return record.paidPeriodEndsAt && realNow < record.paidPeriodEndsAt ? { kind: "paid", plan } : lapsed;
  }
  if (record.renewalFailedAt && stripeStatus === "past_due") {
    const lapsesAt = new Date(record.renewalFailedAt.getTime() + RETRYING_DAYS * DAY_MS);
    return realNow < lapsesAt ? { kind: "retrying", plan, lapsesAt } : lapsed;
  }
  return { kind: "paid", plan };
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

export type PlanTag = { kind: Exclude<PlanStatus["kind"], "lapsed"> } | { kind: "lapsed"; reason: EndReason };

export const planTag = (status: PlanStatus): PlanTag =>
  status.kind === "lapsed" ? { kind: "lapsed", reason: status.reason } : { kind: status.kind };

const END_REASON_LABELS: Record<EndReason, string> = {
  payment_failed: "Payment failed",
  cancelled: "Cancelled",
  free_week_ended: "Free week ended",
};

export const endReasonLabel = (status: PlanTag) => status.kind === "lapsed" ? END_REASON_LABELS[status.reason] : null;

export function mayUploadForWeek(status: PlanStatus, weekOf: string) {
  if (status.kind === "free_week" && !status.cardOnFile) return weekOf < localDateInTimezone(status.endsAt, SCHEDULE_TIMEZONE);
  return status.kind !== "no_plan" && status.kind !== "lapsed";
}

export function planCoversWeek(status: PlanStatus, record: BillingRecord | null, weekOf: string) {
  if (!mayUploadForWeek(status, weekOf)) return false;
  const weekStart = midnightInScheduleTimezone(weekOf);
  if (status.kind === "free_week") return weekOf < localDateInTimezone(status.endsAt, SCHEDULE_TIMEZONE);
  if (status.kind === "retrying") return weekStart < status.lapsesAt;
  if (status.kind !== "paid" || !record || !planEndReason(record)) return true;
  return record.paidPeriodEndsAt !== null && weekStart < record.paidPeriodEndsAt;
}

export function planCoveredWeekStart(status: PlanStatus, record: BillingRecord | null, weekOf: string) {
  if (mayUploadForWeek(status, weekOf)) return true;
  if (status.kind !== "lapsed" || !record) return false;
  const retryEnd = record.renewalFailedAt ? record.renewalFailedAt.getTime() + RETRYING_DAYS * DAY_MS : 0;
  const lastAllowed = Math.max(record.paidPeriodEndsAt?.getTime() ?? 0, retryEnd);
  return midnightInScheduleTimezone(weekOf).getTime() < lastAllowed;
}

export const weeklyUploadWeek = (now: Date) => uploadWeekOf(now, SCHEDULE_TIMEZONE);

export function planChoicePlace(status: PlanStatus, now: Date): PlanChoicePlace | null {
  if (status.kind === "no_plan") return "onboarding";
  return mayUploadForWeek(status, weeklyUploadWeek(now)) ? null : "weekly_upload";
}

export const isFreeWeekLastWeekend = (status: PlanStatus, now: Date) =>
  status.kind === "free_week" && planChoicePlace(status, now) === "weekly_upload";

export const deletionEndsStripePlan = (status: PlanStatus, record: BillingRecord | null) =>
  record !== null && (status.kind === "free_week" || status.kind === "paid" || status.kind === "retrying");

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
