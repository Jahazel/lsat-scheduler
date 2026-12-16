import { currentWeekInTimezone, uploadWeekOf } from "./currentWeeklySchedule";
import type { PlanChoicePlace } from "./planChoice";
import { coverageEnd, midnightInScheduleTimezone, planCoversWeek } from "./planCoverage";
import { isoDateInWeek } from "./scheduleReasonText";
import type { billingRecords, freeWeeks } from "./postgresSchema";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";
import { givesNoWeeklySchedules } from "./stripeStatus";

type BillingRow = typeof billingRecords.$inferSelect;
type PlanName = BillingRow["plan"];

export type BillingRecord = Pick<BillingRow,
  "plan" | "stripeStatus" | "paidPeriodEndsAt" | "renewalFailedAt" | "cancelAtPeriodEnd" | "cancellationReason">;

export type FreeWeek = Pick<typeof freeWeeks.$inferSelect, "endsAt">;

export type AccountPlan = { status: PlanStatus; record: BillingRecord | null };

type EndReason = "payment_failed" | "cancelled" | "free_week_ended";

export type PlanStatus =
  | { kind: "admin" }
  | { kind: "no_plan" }
  | { kind: "free_week"; endsAt: Date }
  | { kind: "paid"; plan: PlanName; ending: boolean; paidUntil: Date | null }
  | { kind: "retrying"; plan: PlanName; lapsesAt: Date }
  | { kind: "lapsed"; reason: EndReason };

function planEndReason(record: BillingRecord): Exclude<EndReason, "free_week_ended"> | null {
  if (record.cancelAtPeriodEnd) return "cancelled";
  if (!givesNoWeeklySchedules(record.stripeStatus)) return null;
  return record.cancellationReason === "cancellation_requested" ? "cancelled" : "payment_failed";
}

export const PLAN_REFUSAL = "Pick a plan to get new weekly schedules.";

export function planStatus(role: string, freeWeek: FreeWeek | null, record: BillingRecord | null, realNow: Date): PlanStatus {
  if (role === "admin") return { kind: "admin" };
  const billing = record && billingStatus(record, realNow);
  if (billing && billing.kind !== "lapsed") return billing;
  if (freeWeek && realNow < freeWeek.endsAt) return { kind: "free_week", endsAt: freeWeek.endsAt };
  if (billing) return billing;
  return freeWeek ? { kind: "lapsed", reason: "free_week_ended" } : { kind: "no_plan" };
}

function billingStatus(record: BillingRecord, realNow: Date): PlanStatus {
  const { plan } = record;
  const endReason = planEndReason(record);
  const paidUntil = record.paidPeriodEndsAt && realNow < record.paidPeriodEndsAt ? record.paidPeriodEndsAt : null;
  const paid = { kind: "paid", plan, ending: endReason !== null, paidUntil } as const;
  const end = coverageEnd(record);
  if (!end) return paid;
  if (realNow >= end) return { kind: "lapsed", reason: endReason ?? "payment_failed" };
  return record.stripeStatus === "past_due" ? { kind: "retrying", plan, lapsesAt: end } : paid;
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

export const mayStartWeeklyUpload = (status: PlanStatus, now: Date) =>
  planCoversWeek({ status, record: null }, uploadWeekOf(now, SCHEDULE_TIMEZONE), "start_upload");

export function planChoicePlace(status: PlanStatus, now: Date): PlanChoicePlace | null {
  if (status.kind === "no_plan") return "onboarding";
  return mayStartWeeklyUpload(status, now) ? null : "weekly_upload";
}

export const isFreeWeekLastWeekend = (status: PlanStatus, now: Date) =>
  status.kind === "free_week" && planChoicePlace(status, now) === "weekly_upload";

export const deletionEndsStripePlan = (status: PlanStatus, record: BillingRecord | null) =>
  record !== null && (status.kind === "paid" || status.kind === "retrying");

export function freeWeekEnd(onboardingFinishedAt: Date) {
  const firstFullWeek = isoDateInWeek(currentWeekInTimezone(onboardingFinishedAt, SCHEDULE_TIMEZONE), 7);
  return midnightInScheduleTimezone(isoDateInWeek(firstFullWeek, 7));
}
