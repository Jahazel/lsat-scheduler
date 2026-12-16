import { describe, expect, it } from "vitest";
import {
  deletionEndsStripePlan, freeWeekEnd, planChoicePlace, planStatus, type BillingRecord, type PlanStatus,
} from "./planStatus";
import { planCoversWeek } from "./planCoverage";

const at = (iso: string) => new Date(iso);
const FREE_WEEK_ENDS = at("2026-11-23T06:00:00.000Z");

const paid: BillingRecord = {
  plan: "weekly", stripeStatus: "active", paidPeriodEndsAt: at("2026-11-30T06:00:00.000Z"),
  renewalFailedAt: null, cancelAtPeriodEnd: false, cancellationReason: null,
};

describe("free week end", () => {
  it.each([
    ["Monday", "2026-11-09T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 13],
    ["Tuesday", "2026-11-10T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 12],
    ["Wednesday", "2026-11-11T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 11],
    ["Thursday", "2026-11-12T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 10],
    ["Friday", "2026-11-13T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 9],
    ["Saturday", "2026-11-14T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 8],
    ["Sunday", "2026-11-15T15:00:00.000Z", "2026-11-23T06:00:00.000Z", 7],
  ])("onboarding on a %s ends the free week at the end of the Sunday that closes the first full week after onboarding", (_day, finished, ends, days) => {
    const end = freeWeekEnd(at(finished));
    expect(end.toISOString()).toBe(ends);
    const onboardingDay = Date.parse(`${finished.slice(0, 10)}T00:00:00.000Z`);
    const lastSunday = Date.parse(`${end.toISOString().slice(0, 10)}T00:00:00.000Z`) - 86_400_000;
    expect((lastSunday - onboardingDay) / 86_400_000).toBe(days);
  });

  it("uses the schedule time zone: late Sunday night in Chicago is still Sunday", () => {
    expect(freeWeekEnd(at("2026-11-16T05:30:00.000Z")).toISOString()).toBe("2026-11-23T06:00:00.000Z");
  });

  it("uses the schedule time zone: just after midnight on Monday in Chicago is Monday", () => {
    expect(freeWeekEnd(at("2026-11-16T06:00:00.000Z")).toISOString()).toBe("2026-11-30T06:00:00.000Z");
  });

  it("ends at Chicago midnight across a daylight saving change", () => {
    expect(freeWeekEnd(at("2026-10-28T15:00:00.000Z")).toISOString()).toBe("2026-11-09T06:00:00.000Z");
    expect(freeWeekEnd(at("2027-03-03T15:00:00.000Z")).toISOString()).toBe("2027-03-15T05:00:00.000Z");
  });
});

describe("plan status", () => {
  it("gives no plan without a free week or a billing record", () => {
    expect(planStatus("student", null, null, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "no_plan" });
  });

  describe("with a free week and no card", () => {
    const freeWeek = { endsAt: FREE_WEEK_ENDS };

    it("gives the free week, with no plan name, through its last second", () => {
      expect(planStatus("student", freeWeek, null, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS });
      expect(planStatus("student", freeWeek, null, at("2026-11-23T05:59:59.999Z"))).toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS });
    });

    it("lapses the student with the reason free week ended from its first second after", () => {
      expect(planStatus("student", freeWeek, null, FREE_WEEK_ENDS)).toEqual({ kind: "lapsed", reason: "free_week_ended", opensBuiltAheadUntil: null });
      expect(planStatus("student", freeWeek, null, at("2027-01-01T00:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "free_week_ended", opensBuiltAheadUntil: null });
    });

    it("gives paid once the student pays, in the free week or after it", () => {
      expect(planStatus("student", freeWeek, paid, at("2026-11-21T12:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly", ending: false, paidUntil: at("2026-11-30T06:00:00.000Z"), buildsUntil: null });
      expect(planStatus("student", freeWeek, paid, at("2026-11-25T12:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly", ending: false, paidUntil: at("2026-11-30T06:00:00.000Z"), buildsUntil: null });
    });

    it("keeps the billing record's lapsed reason after the free week, and the free week before its end", () => {
      const cancelled = { ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: at("2026-11-20T06:00:00.000Z") };
      expect(planStatus("student", freeWeek, cancelled, at("2026-11-21T12:00:00.000Z"))).toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS });
      expect(planStatus("student", freeWeek, cancelled, FREE_WEEK_ENDS))
        .toEqual({ kind: "lapsed", reason: "payment_failed", opensBuiltAheadUntil: at("2026-11-20T06:00:00.000Z") });
    });

    it("gives admin to an admin", () => {
      expect(planStatus("admin", freeWeek, null, FREE_WEEK_ENDS)).toEqual({ kind: "admin" });
    });

    it("allows an upload for a week before the free week's end and refuses one for the week it ends on", () => {
      const lastSecond = planStatus("student", freeWeek, null, at("2026-11-23T05:59:59.999Z"));
      expect(planCoversWeek(lastSecond, "2026-11-16", "start_upload")).toBe(true);
      expect(planCoversWeek(lastSecond, "2026-11-23", "start_upload")).toBe(false);
      expect(planCoversWeek(planStatus("student", freeWeek, null, FREE_WEEK_ENDS), "2026-11-16", "start_upload")).toBe(false);
    });

    it.each([
      ["the first weekend", "2026-11-15T18:00:00.000Z", null],
      ["the last Friday", "2026-11-21T05:59:59.999Z", null],
      ["the last Saturday", "2026-11-21T06:00:00.000Z", "weekly_upload"],
      ["the last Sunday", "2026-11-23T05:59:59.999Z", "weekly_upload"],
      ["the Monday after", "2026-11-23T06:00:00.000Z", "weekly_upload"],
    ])("opens Plan choice in place of the weekly upload on %s: %s", (_when, now, place) => {
      expect(planChoicePlace(planStatus("student", freeWeek, null, at(now)), at(now))).toBe(place);
    });
  });

  it.each(["incomplete", "active"] as const)(
    "gives a new plan paid while Stripe says %s",
    (stripeStatus) => {
      expect(planStatus("student", null, { ...paid, stripeStatus }, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly", ending: false, paidUntil: at("2026-11-30T06:00:00.000Z"), buildsUntil: null });
    },
  );

  it("lapses a new plan when its first payment never goes through", () => {
    const expired = { ...paid, stripeStatus: "incomplete_expired" as const, paidPeriodEndsAt: at("2026-11-12T00:00:00.000Z") };
    expect(planStatus("student", null, expired, at("2026-11-13T00:00:00.000Z")))
      .toEqual({ kind: "lapsed", reason: "payment_failed", opensBuiltAheadUntil: at("2026-11-12T00:00:00.000Z") });
  });

  it("gives retrying for 7 days after a failed renewal, then lapsed", () => {
    const failed = { ...paid, stripeStatus: "past_due" as const, renewalFailedAt: at("2026-11-30T07:00:00.000Z") };
    expect(planStatus("student", null, failed, at("2026-12-07T06:59:59.000Z")))
      .toEqual({ kind: "retrying", plan: "weekly", lapsesAt: at("2026-12-07T07:00:00.000Z") });
    expect(planStatus("student", null, failed, at("2026-12-07T07:00:00.000Z")))
      .toEqual({ kind: "lapsed", reason: "payment_failed", opensBuiltAheadUntil: at("2026-12-07T07:00:00.000Z") });
  });

  it("gives a failed payment when Stripe ends the plan after its last retry", () => {
    const ended = { ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: at("2026-12-07T07:00:00.000Z") };
    expect(planStatus("student", null, ended, at("2026-12-07T07:00:00.000Z")))
      .toEqual({ kind: "lapsed", reason: "payment_failed", opensBuiltAheadUntil: at("2026-12-07T07:00:00.000Z") });
    expect(planStatus("student", null, { ...ended, cancellationReason: "payment_failed" }, at("2026-12-07T07:00:00.000Z")))
      .toEqual({ kind: "lapsed", reason: "payment_failed", opensBuiltAheadUntil: at("2026-12-07T07:00:00.000Z") });
  });

  it("keeps renewing a plan whose cancel the student undid, whatever reason Stripe still holds", () => {
    const undone = { ...paid, cancellationReason: "cancellation_requested" as const };
    expect(planStatus("student", null, undone, at("2026-11-23T06:05:00.000Z"))).toEqual({ kind: "paid", plan: "weekly", ending: false, paidUntil: at("2026-11-30T06:00:00.000Z"), buildsUntil: null });
  });

  it("gives a cancel when the plan is cancelled at once in the Stripe Dashboard", () => {
    const ended = { ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: at("2026-11-25T12:00:00.000Z"), cancellationReason: "cancellation_requested" as const };
    expect(planStatus("student", null, ended, at("2026-11-25T12:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "cancelled", opensBuiltAheadUntil: at("2026-11-25T12:00:00.000Z") });
  });

  it("gives paid again once Stripe's retry of a failed renewal succeeds", () => {
    const recovered = { ...paid, stripeStatus: "active" as const, renewalFailedAt: at("2026-11-30T07:00:00.000Z") };
    expect(planStatus("student", null, recovered, at("2026-12-10T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly", ending: false, paidUntil: null, buildsUntil: null });
  });

  it("keeps a paid student who cancels until the paid period ends", () => {
    const cancelled = { ...paid, stripeStatus: "canceled" as const, cancelAtPeriodEnd: true };
    expect(planStatus("student", null, cancelled, at("2026-11-29T12:00:00.000Z")))
      .toEqual({ kind: "paid", plan: "weekly", ending: true, paidUntil: at("2026-11-30T06:00:00.000Z"), buildsUntil: at("2026-11-30T06:00:00.000Z") });
    expect(planStatus("student", null, cancelled, at("2026-11-30T06:00:00.000Z")))
      .toEqual({ kind: "lapsed", reason: "cancelled", opensBuiltAheadUntil: at("2026-11-30T06:00:00.000Z") });
  });

  it("reports the new plan after a plan switch and keeps the student paid", () => {
    expect(planStatus("student", null, { ...paid, plan: "monthly" }, at("2026-12-01T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "monthly", ending: false, paidUntil: null, buildsUntil: null });
  });

  it("gives admin to an admin, with or without a billing record", () => {
    expect(planStatus("admin", null, null, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "admin" });
    expect(planStatus("admin", null, { ...paid, stripeStatus: "canceled" }, at("2027-06-01T00:00:00.000Z"))).toEqual({ kind: "admin" });
  });

  it("ends a Stripe plan at deletion for paid and retrying, and not for the free week, admin, no plan, or lapsed", () => {
    const statuses: PlanStatus[] = [
      { kind: "free_week", endsAt: FREE_WEEK_ENDS },
      { kind: "paid", plan: "monthly", ending: false, paidUntil: null, buildsUntil: null },
      { kind: "retrying", plan: "weekly", lapsesAt: FREE_WEEK_ENDS },
      { kind: "admin" },
      { kind: "no_plan" },
      { kind: "lapsed", reason: "cancelled", opensBuiltAheadUntil: null },
    ];
    expect(statuses.map((status) => deletionEndsStripePlan(status))).toEqual([false, true, true, false, false, false]);
  });
});

describe("billing dates on the plan status", () => {
  it.each([
    ["a renewing plan", paid, null],
    ["a cancel that waits for the period end", { ...paid, cancelAtPeriodEnd: true }, at("2026-11-30T06:00:00.000Z")],
    ["a cancel with no saved period end", { ...paid, cancelAtPeriodEnd: true, paidPeriodEndsAt: null }, at("1970-01-01T00:00:00.000Z")],
    ["a plan Stripe ended whose paid period still runs", { ...paid, stripeStatus: "canceled" }, at("2026-11-30T06:00:00.000Z")],
    ["a plan past due with no failure saved", { ...paid, stripeStatus: "past_due" }, null],
  ] as const)("builds next week for %s while the week starts before %s", (_name, record, buildsUntil) => {
    expect(planStatus("student", null, record, at("2026-11-29T12:00:00.000Z"))).toMatchObject({ kind: "paid", buildsUntil });
  });

  it.each([
    ["a plan Stripe ended", { ...paid, stripeStatus: "canceled" }, at("2026-11-30T06:00:00.000Z")],
    ["a plan Stripe ended with no saved period end", { ...paid, stripeStatus: "canceled", paidPeriodEndsAt: null }, null],
    ["an unpaid plan, 7 days after its renewal failed", { ...paid, stripeStatus: "unpaid", renewalFailedAt: at("2026-11-30T07:00:00.000Z") }, at("2026-12-07T07:00:00.000Z")],
    ["an unpaid plan with no saved renewal failure", { ...paid, stripeStatus: "unpaid" }, at("2026-11-30T06:00:00.000Z")],
  ] as const)("opens a week built ahead for %s while the week starts before %s", (_name, record, opensBuiltAheadUntil) => {
    expect(planStatus("student", null, record, at("2026-12-08T12:00:00.000Z"))).toMatchObject({ kind: "lapsed", opensBuiltAheadUntil });
  });
});
