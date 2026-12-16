import { describe, expect, it } from "vitest";
import { freeWeekEndingNote, planProblemNote, showsUploadCard } from "./planNotes";
import { planStatus, type BillingRecord } from "./planStatus";

const FREE_WEEK_ENDS = new Date("2026-11-23T06:00:00.000Z");
const freeWeek = { endsAt: FREE_WEEK_ENDS };
const paid: BillingRecord = {
  plan: "weekly", stripeStatus: "active", paidPeriodEndsAt: new Date("2026-12-28T06:00:00.000Z"),
  renewalFailedAt: null, cancelAtPeriodEnd: false, cancellationReason: null,
};

function noteAt(iso: string) {
  const now = new Date(iso);
  return freeWeekEndingNote(planStatus("student", freeWeek, null, now), now);
}

describe("freeWeekEndingNote", () => {
  it.each([
    ["on its first day", "2026-11-11T18:00:00.000Z"],
    ["on its last Friday", "2026-11-21T05:59:59.999Z"],
  ])("tells a student in the free week when it ends, with no pay button, %s", (_when, iso) => {
    expect(noteAt(iso)).toEqual({
      lead: "Your free week ends Sun,\u00a0Nov\u00a022.", rest: "You pick a plan on the last weekend.",
    });
  });

  it.each([
    ["Saturday", "2026-11-21T06:00:00.000Z", "Your free week ends Sunday."],
    ["Sunday", "2026-11-23T05:59:59.999Z", "Your free week ends today."],
  ])("offers Pick a plan on the free week's last %s", (_day, iso, lead) => {
    expect(noteAt(iso)).toEqual({ lead, rest: "Pick a plan to get next week's weekly schedule.", action: "pick_plan" });
  });

  it("is gone once the free week ends, and never shows outside a free week", () => {
    expect(noteAt("2026-11-23T06:00:00.000Z")).toBeNull();
    const now = new Date("2026-11-21T18:00:00.000Z");
    expect(freeWeekEndingNote({ kind: "admin" }, now)).toBeNull();
    expect(freeWeekEndingNote({ kind: "paid", plan: "weekly", ending: false, paidUntil: null, buildsUntil: null }, now)).toBeNull();
  });
});

describe("planProblemNote", () => {
  const noteAt = (record: BillingRecord, iso: string) => planProblemNote(planStatus("student", null, record, new Date(iso)));

  it("asks a retrying student to update their card by a deadline that stays on one line", () => {
    const failing = { ...paid, stripeStatus: "past_due" as const, renewalFailedAt: new Date("2026-12-28T07:00:00.000Z") };
    expect(noteAt(failing, "2026-12-30T18:00:00.000Z")).toEqual({
      lead: "Your last payment didn't go through.",
      rest: "Update your card by Mon,\u00a0Jan\u00a04 to keep your plan.",
      action: "update_card",
    });
  });

  it("tells a student whose free week ended with no plan to pick one", () => {
    expect(planProblemNote(planStatus("student", { endsAt: FREE_WEEK_ENDS }, null, FREE_WEEK_ENDS))).toEqual({
      lead: "Your free week has ended.", rest: "Pick a plan to get new weekly schedules.", action: "pick_plan",
    });
  });

  it("tells a student who cancelled that their plan has ended after the paid period", () => {
    const ended = { lead: "Your plan has ended.", rest: "Pick a plan to get new weekly schedules.", action: "pick_plan" };
    expect(noteAt({ ...paid, stripeStatus: "canceled", cancelAtPeriodEnd: true }, "2026-12-29T18:00:00.000Z")).toEqual(ended);
  });

  it("tells a student whose plan was cancelled at once in the Stripe Dashboard that their plan has ended", () => {
    const cancelledAtOnce = {
      ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: new Date("2026-12-10T18:00:00.000Z"), cancellationReason: "cancellation_requested" as const,
    };
    expect(noteAt(cancelledAtOnce, "2026-12-10T18:00:00.000Z")).toEqual({
      lead: "Your plan has ended.", rest: "Pick a plan to get new weekly schedules.", action: "pick_plan",
    });
  });

  it("still says the payment didn't go through when Stripe ends the plan after its last retry", () => {
    const endedByStripe = {
      ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: new Date("2026-12-10T18:00:00.000Z"), cancellationReason: "payment_failed" as const,
    };
    expect(noteAt(endedByStripe, "2026-12-10T18:00:00.000Z")?.lead).toBe("Your payment didn't go through.");
  });

  it("shows no note to admins, paid students, free week students, or a student with no plan", () => {
    const now = "2026-11-21T18:00:00.000Z";
    expect(planProblemNote(planStatus("admin", null, { ...paid, stripeStatus: "canceled" }, new Date(now)))).toBeNull();
    expect(noteAt(paid, now)).toBeNull();
    expect(planProblemNote(planStatus("student", freeWeek, null, new Date(now)))).toBeNull();
    expect(planProblemNote(planStatus("student", null, null, new Date(now)))).toBeNull();
  });
});

describe("showsUploadCard", () => {
  it("offers Plan next week on the weekend, except to a lapsed student", () => {
    const saturday = new Date("2026-11-28T18:00:00.000Z");
    expect(showsUploadCard({ kind: "paid", plan: "weekly", ending: false, paidUntil: null, buildsUntil: null }, [], saturday)).toBe(true);
    expect(showsUploadCard(planStatus("student", freeWeek, null, saturday), [], saturday)).toBe(false);
  });
});
