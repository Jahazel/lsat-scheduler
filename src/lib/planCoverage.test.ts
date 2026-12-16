import { describe, expect, it } from "vitest";
import { coverageEnd, planCoversWeek, type WeekPurpose } from "./planCoverage";
import { planStatus, type BillingRecord, type FreeWeek, type PlanStatus } from "./planStatus";
import { billingRecordFrom, type SaveSource, type Subscription } from "./stripeMessages";

const at = (iso: string) => new Date(iso);
const NOW = at("2026-12-05T18:00:00.000Z");
const THIS_WEEK = "2026-11-30";
const NEXT_WEEK = "2026-12-07";
const FAILED_AT = at("2026-11-30T07:00:00.000Z");

function subscription(changes: Partial<Subscription> = {}, period = { start: "2026-11-30T06:00:00.000Z", end: "2026-12-07T06:00:00.000Z" }): Subscription {
  return {
    id: "sub_1", customer: "cus_1", status: "active", created: 1_790_000_000, metadata: { account_id: "acc" },
    ended_at: null, cancel_at: null, cancel_at_period_end: false, cancellation_details: null,
    items: { data: [{ current_period_start: at(period.start), current_period_end: at(period.end), price: { recurring: { interval: "week", interval_count: 1 } } }] },
    latest_invoice: { created: FAILED_AT, status_transitions: { finalized_at: FAILED_AT } },
    ...changes,
  };
}

const EARLIER_RECORD = { stripeSubscriptionId: "sub_1", renewalFailedAt: FAILED_AT };

const pastDue = (failedAt: string) => subscription({
  status: "past_due", latest_invoice: { created: at(failedAt), status_transitions: { finalized_at: at(failedAt) } },
});
const ended = (reason: "payment_failed" | "cancellation_requested") =>
  subscription({ status: "canceled", ended_at: at("2026-12-02T06:00:00.000Z"), cancellation_details: { reason } });

const BOTH = ["message", "restore"] as const;
const BOTH_WEEKS = [THIS_WEEK, NEXT_WEEK];
const NO_WEEK: string[] = [];

type Row = {
  name: string;
  plan: Subscription | { freeWeek: FreeWeek | null; role?: string };
  sources: readonly SaveSource[];
  status: string;
  startUpload: string[];
  buildNextWeek: string[];
  openBuiltAhead: string[];
};

const ROWS: Row[] = [
  { name: "no plan", plan: { freeWeek: null }, sources: [], status: "no_plan", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: NO_WEEK },
  { name: "a free week that ends next Monday", plan: { freeWeek: { endsAt: at("2026-12-07T06:00:00.000Z") } }, sources: [], status: "free_week", startUpload: [THIS_WEEK], buildNextWeek: [THIS_WEEK], openBuiltAhead: [THIS_WEEK] },
  { name: "a free week that ended this Monday", plan: { freeWeek: { endsAt: at("2026-11-30T06:00:00.000Z") } }, sources: [], status: "lapsed: free_week_ended", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: NO_WEEK },
  { name: "an admin", plan: { freeWeek: null, role: "admin" }, sources: [], status: "admin", startUpload: BOTH_WEEKS, buildNextWeek: BOTH_WEEKS, openBuiltAhead: BOTH_WEEKS },
  { name: "a paid plan", plan: subscription(), sources: BOTH, status: "paid", startUpload: BOTH_WEEKS, buildNextWeek: BOTH_WEEKS, openBuiltAhead: BOTH_WEEKS },
  { name: "a cancel at the period end, next Monday", plan: subscription({ cancel_at_period_end: true }), sources: BOTH, status: "paid", startUpload: BOTH_WEEKS, buildNextWeek: [THIS_WEEK], openBuiltAhead: BOTH_WEEKS },
  { name: "a cancel at a set time", plan: subscription({ cancel_at: at("2026-12-07T06:00:00.000Z") }), sources: BOTH, status: "paid", startUpload: BOTH_WEEKS, buildNextWeek: [THIS_WEEK], openBuiltAhead: BOTH_WEEKS },
  { name: "a cancel at the period end, next Wednesday", plan: subscription({ cancel_at_period_end: true }, { start: "2026-12-02T06:00:00.000Z", end: "2026-12-09T06:00:00.000Z" }), sources: BOTH, status: "paid", startUpload: BOTH_WEEKS, buildNextWeek: BOTH_WEEKS, openBuiltAhead: BOTH_WEEKS },
  { name: "a retry that lapses after next Monday starts", plan: pastDue("2026-11-30T07:00:00.000Z"), sources: BOTH, status: "retrying", startUpload: BOTH_WEEKS, buildNextWeek: BOTH_WEEKS, openBuiltAhead: BOTH_WEEKS },
  { name: "a retry that lapses before next Monday starts", plan: pastDue("2026-11-30T05:00:00.000Z"), sources: BOTH, status: "retrying", startUpload: BOTH_WEEKS, buildNextWeek: [THIS_WEEK], openBuiltAhead: BOTH_WEEKS },
  { name: "a retry that lapsed", plan: pastDue("2026-11-23T07:00:00.000Z"), sources: BOTH, status: "lapsed: payment_failed", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: [THIS_WEEK] },
  { name: "an unpaid plan", plan: subscription({ status: "unpaid" }), sources: BOTH, status: "lapsed: payment_failed", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: BOTH_WEEKS },
  { name: "a plan Stripe ended after its retries", plan: ended("payment_failed"), sources: BOTH, status: "lapsed: payment_failed", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: [THIS_WEEK] },
  { name: "a plan cancelled at once", plan: ended("cancellation_requested"), sources: BOTH, status: "lapsed: cancelled", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: [THIS_WEEK] },
  { name: "a paused plan", plan: subscription({ status: "paused" }), sources: ["message"], status: "lapsed: payment_failed", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: BOTH_WEEKS },
  { name: "a paused plan", plan: subscription({ status: "paused" }), sources: ["restore"], status: "lapsed: payment_failed", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: NO_WEEK },
];

function answers(record: BillingRecord | null, freeWeek: FreeWeek | null, role = "student") {
  const plan = { status: planStatus(role, freeWeek, record, NOW), record };
  const coveredWeeks = (purpose: WeekPurpose) => BOTH_WEEKS.filter((week) => planCoversWeek(plan, week, purpose));
  const { status } = plan;
  return {
    status: status.kind === "lapsed" ? `lapsed: ${status.reason}` : status.kind,
    startUpload: coveredWeeks("start_upload"),
    buildNextWeek: coveredWeeks("build_next_week"),
    openBuiltAhead: coveredWeeks("open_built_ahead"),
  };
}

describe(`plan coverage of the weeks of ${THIS_WEEK} and ${NEXT_WEEK}, from a Stripe subscription, at ${NOW.toISOString()}`, () => {
  for (const { name, plan, sources, ...expected } of ROWS) {
    if (!("id" in plan)) {
      it(name, () => expect(answers(null, plan.freeWeek, plan.role)).toEqual(expected));
      continue;
    }
    for (const from of sources) {
      it(`${name}, saved by a ${from}`, () => {
        expect(answers(billingRecordFrom(plan, EARLIER_RECORD, from), null)).toEqual(expected);
      });
    }
  }

  it("closes the week an unpaid plan's message save finds no earlier failure for", () => {
    const record = billingRecordFrom(subscription({ status: "unpaid" }), undefined, "message");
    expect(answers(record, null)).toEqual({ status: "lapsed: payment_failed", startUpload: NO_WEEK, buildNextWeek: NO_WEEK, openBuiltAhead: NO_WEEK });
  });
});

const FREE_WEEK_ENDS = at("2026-11-23T06:00:00.000Z");

const paid: BillingRecord = {
  plan: "weekly", stripeStatus: "active", paidPeriodEndsAt: at("2026-11-30T06:00:00.000Z"),
  renewalFailedAt: null, cancelAtPeriodEnd: false, cancellationReason: null,
};

describe("plan coverage for each purpose", () => {
  it("allows a weekly upload in the free week, paid, retrying, and admin, and refuses no plan and lapsed", () => {
    const statuses: PlanStatus[] = [
      { kind: "free_week", endsAt: FREE_WEEK_ENDS },
      { kind: "paid", plan: "monthly", ending: false, paidUntil: null },
      { kind: "retrying", plan: "weekly", lapsesAt: FREE_WEEK_ENDS },
      { kind: "admin" },
      { kind: "no_plan" },
      { kind: "lapsed", reason: "cancelled" },
    ];
    expect(statuses.map((status) => planCoversWeek({ status, record: null }, "2026-11-16", "start_upload"))).toEqual([true, true, true, true, false, false]);
  });

  it.each([
    ["a renewing paid plan", { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, paid, true],
    ["a cancelled plan paid into next week", { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, { ...paid, cancelAtPeriodEnd: true, paidPeriodEndsAt: at("2026-12-07T06:00:00.000Z") }, true],
    ["a cancelled plan whose paid period ends Sunday", { kind: "paid", plan: "weekly", ending: false, paidUntil: null },
      { ...paid, cancelAtPeriodEnd: true, paidPeriodEndsAt: at("2026-11-30T05:59:59.000Z") }, false],
    ["a retry that lapses after Monday starts", { kind: "retrying", plan: "weekly", lapsesAt: at("2026-11-30T06:00:01.000Z") }, paid, true],
    ["a retry that lapses before Monday", { kind: "retrying", plan: "weekly", lapsesAt: at("2026-11-29T18:00:00.000Z") }, paid, false],
    ["a no-card free week that covers the week", { kind: "free_week", endsAt: at("2026-12-07T06:00:00.000Z") }, null, true],
    ["a no-card free week that ends on its Monday", { kind: "free_week", endsAt: at("2026-11-30T06:00:00.000Z") }, null, false],
    ["an admin", { kind: "admin" }, null, true],
  ] as const)("says whether the plan known now covers the week starting Mon, Nov 30, for %s", (_name, status, record, covers) => {
    expect(planCoversWeek({ status, record }, "2026-11-30", "build_next_week")).toBe(covers);
  });

  it.each([
    ["a paid period that ends mid-week", { ...paid, stripeStatus: "canceled", paidPeriodEndsAt: at("2026-12-02T06:00:00.000Z") }, true],
    ["a paid period that ended before Monday", { ...paid, stripeStatus: "canceled", paidPeriodEndsAt: at("2026-11-30T05:59:59.000Z") }, false],
    ["a paid period that ended at Monday's start", { ...paid, stripeStatus: "canceled", paidPeriodEndsAt: at("2026-11-30T06:00:00.000Z") }, false],
    ["an unpaid plan whose retry window covered Monday", { ...paid, stripeStatus: "unpaid", paidPeriodEndsAt: at("2026-11-26T06:00:00.000Z"),
      renewalFailedAt: at("2026-11-26T07:00:00.000Z") }, true],
    ["an unpaid plan whose retry window ended before Monday", { ...paid, stripeStatus: "unpaid", paidPeriodEndsAt: at("2026-11-22T06:00:00.000Z"),
      renewalFailedAt: at("2026-11-22T07:00:00.000Z") }, false],
    ["an unpaid plan whose renewal at Monday's start failed", { ...paid, stripeStatus: "unpaid", paidPeriodEndsAt: at("2026-11-30T06:00:00.000Z"),
      renewalFailedAt: at("2026-11-30T07:00:00.000Z") }, true],
    ["no billing record after the free week", null, false],
  ] as const)("says whether a lapsed plan covered the start of the week of Mon, Nov 30, for %s", (_name, record, covered) => {
    expect(planCoversWeek({ status: { kind: "lapsed", reason: "cancelled" }, record }, "2026-11-30", "open_built_ahead")).toBe(covered);
    expect(planCoversWeek({ status: { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, record }, "2026-11-30", "open_built_ahead")).toBe(true);
  });

});

describe("coverage end", () => {
  it.each([
    ["a renewing plan", paid, null],
    ["a cancel that waits for the period end", { ...paid, cancelAtPeriodEnd: true }, null],
    ["a plan Stripe ended", { ...paid, stripeStatus: "canceled" }, at("2026-11-30T06:00:00.000Z")],
    ["a plan Stripe ended with no saved period end", { ...paid, stripeStatus: "canceled", paidPeriodEndsAt: null }, at("1970-01-01T00:00:00.000Z")],
    ["a failed renewal, 7 days after it failed", { ...paid, stripeStatus: "past_due", renewalFailedAt: FAILED_AT }, at("2026-12-07T07:00:00.000Z")],
    ["a plan past due with no failure saved", { ...paid, stripeStatus: "past_due" }, null],
    ["an unpaid plan, at its period start", { ...paid, stripeStatus: "unpaid", renewalFailedAt: FAILED_AT }, at("2026-11-30T06:00:00.000Z")],
  ] as const)("ends %s", (_name, record, end) => {
    expect(coverageEnd(record)).toEqual(end);
  });
});
