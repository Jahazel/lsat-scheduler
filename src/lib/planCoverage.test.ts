import { describe, expect, it } from "vitest";
import { mayUploadForWeek, planCoveredWeekStart, planCoversWeek, planStatus, type BillingRecord, type FreeWeek } from "./planStatus";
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

// Each row: a plan, then its status at Saturday, Dec 5, and, for the weeks of Mon, Nov 30 and Mon, Dec 7, whether the
// plan covers the week to start an upload, to build next week, and to open a week built ahead.
const ROWS: [string, Subscription | { freeWeek: FreeWeek | null; role?: string }, readonly SaveSource[], string, string, string, string][] = [
  ["no plan", { freeWeek: null }, [], "no_plan", "no no", "no no", "no no"],
  ["a free week that ends next Monday", { freeWeek: { endsAt: at("2026-12-07T06:00:00.000Z") } }, [], "free_week", "yes no", "yes no", "yes no"],
  ["a free week that ended this Monday", { freeWeek: { endsAt: at("2026-11-30T06:00:00.000Z") } }, [], "lapsed: free_week_ended", "no no", "no no", "no no"],
  ["an admin", { freeWeek: null, role: "admin" }, [], "admin", "yes yes", "yes yes", "yes yes"],
  ["a paid plan", subscription(), BOTH, "paid", "yes yes", "yes yes", "yes yes"],
  ["a cancel at the period end, next Monday", subscription({ cancel_at_period_end: true }), BOTH, "paid", "yes yes", "yes no", "yes yes"],
  ["a cancel at a set time", subscription({ cancel_at: at("2026-12-07T06:00:00.000Z") }), BOTH, "paid", "yes yes", "yes no", "yes yes"],
  ["a cancel at the period end, next Wednesday",
    subscription({ cancel_at_period_end: true }, { start: "2026-12-02T06:00:00.000Z", end: "2026-12-09T06:00:00.000Z" }),
    BOTH, "paid", "yes yes", "yes yes", "yes yes"],
  ["a retry that lapses after next Monday starts", pastDue("2026-11-30T07:00:00.000Z"), BOTH, "retrying", "yes yes", "yes yes", "yes yes"],
  ["a retry that lapses before next Monday starts", pastDue("2026-11-30T05:00:00.000Z"), BOTH, "retrying", "yes yes", "yes no", "yes yes"],
  ["a retry that lapsed", pastDue("2026-11-23T07:00:00.000Z"), BOTH, "lapsed: payment_failed", "no no", "no no", "yes no"],
  ["an unpaid plan", subscription({ status: "unpaid" }), BOTH, "lapsed: payment_failed", "no no", "no no", "yes yes"],
  ["a plan Stripe ended after its retries", ended("payment_failed"), BOTH, "lapsed: payment_failed", "no no", "no no", "yes no"],
  ["a plan cancelled at once", ended("cancellation_requested"), BOTH, "lapsed: cancelled", "no no", "no no", "yes no"],
  ["a paused plan", subscription({ status: "paused" }), ["message"], "lapsed: payment_failed", "no no", "no no", "yes yes"],
  ["a paused plan", subscription({ status: "paused" }), ["restore"], "lapsed: payment_failed", "no no", "no no", "no no"],
];

const yesNo = (answers: boolean[]) => answers.map((answer) => (answer ? "yes" : "no")).join(" ");

function answers(record: BillingRecord | null, freeWeek: FreeWeek | null, role = "student") {
  const status = planStatus(role, freeWeek, record, NOW);
  const weeks = [THIS_WEEK, NEXT_WEEK];
  return [
    status.kind === "lapsed" ? `lapsed: ${status.reason}` : status.kind,
    yesNo(weeks.map((week) => mayUploadForWeek(status, week))),
    yesNo(weeks.map((week) => planCoversWeek(status, record, week))),
    yesNo(weeks.map((week) => planCoveredWeekStart(status, record, week))),
  ];
}

describe("plan coverage, from a Stripe subscription to whether the plan covers a week", () => {
  for (const [name, plan, sources, ...expected] of ROWS) {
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
    expect(answers(record, null)).toEqual(["lapsed: payment_failed", "no no", "no no", "no no"]);
  });
});
