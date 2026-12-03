import { describe, expect, it } from "vitest";
import {
  deletionEndsStripePlan, freeWeekEnd, isHeldWeek, mayUploadForWeek, planChoicePlace, planCoveredWeekStart, planCoversWeek, planStatus, type BillingRecord, type PlanStatus,
} from "./planStatus";

const at = (iso: string) => new Date(iso);
const FREE_WEEK_ENDS = at("2026-11-23T06:00:00.000Z");

const inFreeWeek: BillingRecord = {
  plan: "weekly", stripeStatus: "trialing", freeWeekEndsAt: FREE_WEEK_ENDS,
  paidPeriodEndsAt: FREE_WEEK_ENDS, firstChargeSucceeded: false, renewalFailedAt: null, cancelAtPeriodEnd: false, cancellationReason: null,
};
const paid: BillingRecord = {
  ...inFreeWeek, stripeStatus: "active", firstChargeSucceeded: true, paidPeriodEndsAt: at("2026-11-30T06:00:00.000Z"),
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
      expect(planStatus("student", freeWeek, null, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: false });
      expect(planStatus("student", freeWeek, null, at("2026-11-23T05:59:59.999Z"))).toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: false });
    });

    it("lapses the student with the reason free week ended from its first second after", () => {
      expect(planStatus("student", freeWeek, null, FREE_WEEK_ENDS)).toEqual({ kind: "lapsed", reason: "free_week_ended" });
      expect(planStatus("student", freeWeek, null, at("2027-01-01T00:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "free_week_ended" });
    });

    it("gives paid once the student pays, in the free week or after it", () => {
      const chargedToday = { ...paid, freeWeekEndsAt: null, firstChargeSucceeded: false };
      expect(planStatus("student", freeWeek, chargedToday, at("2026-11-21T12:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
      expect(planStatus("student", freeWeek, paid, at("2026-11-25T12:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
    });

    it("keeps the billing record's lapsed reason after the free week, and the free week before its end", () => {
      const cancelled = { ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: at("2026-11-20T06:00:00.000Z") };
      expect(planStatus("student", freeWeek, cancelled, at("2026-11-21T12:00:00.000Z"))).toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: false });
      expect(planStatus("student", freeWeek, cancelled, FREE_WEEK_ENDS)).toEqual({ kind: "lapsed", reason: "payment_failed" });
    });

    it("gives admin to an admin", () => {
      expect(planStatus("admin", freeWeek, null, FREE_WEEK_ENDS)).toEqual({ kind: "admin" });
    });

    it("allows an upload for a week before the free week's end and refuses one for the week it ends on", () => {
      const lastSecond = planStatus("student", freeWeek, null, at("2026-11-23T05:59:59.999Z"));
      expect(mayUploadForWeek(lastSecond, "2026-11-16")).toBe(true);
      expect(mayUploadForWeek(lastSecond, "2026-11-23")).toBe(false);
      expect(mayUploadForWeek(planStatus("student", freeWeek, null, FREE_WEEK_ENDS), "2026-11-16")).toBe(false);
    });

    it("keeps the card-first free week's upload open for the week it ends on, since its plan is already picked", () => {
      expect(mayUploadForWeek(planStatus("student", null, inFreeWeek, at("2026-11-21T18:00:00.000Z")), "2026-11-23")).toBe(true);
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

  it("gives the card-first free week until its Sunday ends, with no plan name", () => {
    expect(planStatus("student", null, inFreeWeek, at("2026-11-23T05:59:59.000Z")))
      .toEqual({ kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: true });
  });

  it("keeps a student who cancels in the free week until it ends, then lapses them", () => {
    const cancelled = { ...inFreeWeek, stripeStatus: "canceled" as const, cancelAtPeriodEnd: true };
    expect(planStatus("student", null, cancelled, at("2026-11-20T12:00:00.000Z")).kind).toBe("free_week");
    expect(planStatus("student", null, cancelled, FREE_WEEK_ENDS)).toEqual({ kind: "lapsed", reason: "cancelled" });
  });

  it("lapses a student who cancels in the free week once it ends, while Stripe still says trialing", () => {
    const cancelled = { ...inFreeWeek, cancelAtPeriodEnd: true, cancellationReason: "cancellation_requested" as const };
    expect(planStatus("student", null, cancelled, at("2026-11-23T06:05:00.000Z"))).toEqual({ kind: "lapsed", reason: "cancelled" });
  });

  it("lapses a student at once when the first charge fails", () => {
    const failed = { ...inFreeWeek, stripeStatus: "past_due" as const };
    expect(planStatus("student", null, failed, at("2026-11-23T07:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "payment_failed" });
  });

  it("does not lapse a student after the free week while the first charge is still being made", () => {
    const charging = { ...inFreeWeek, stripeStatus: "active" as const };
    expect(planStatus("student", null, charging, at("2026-11-23T06:30:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
  });

  it("gives paid once the first charge succeeds", () => {
    expect(planStatus("student", null, paid, at("2026-11-25T12:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
  });

  it.each(["incomplete", "active"] as const)(
    "gives a new plan with no free week paid while Stripe says %s and its first invoice is not paid yet",
    (stripeStatus) => {
      const pending = { ...paid, freeWeekEndsAt: null, stripeStatus, firstChargeSucceeded: false };
      expect(planStatus("student", null, pending, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
      expect(planStatus("student", null, { ...pending, firstChargeSucceeded: true }, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
    },
  );

  it("lapses a new plan with no free week when its first payment never goes through", () => {
    const expired = { ...paid, freeWeekEndsAt: null, stripeStatus: "incomplete_expired" as const, firstChargeSucceeded: false };
    expect(planStatus("student", null, expired, at("2026-11-13T00:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "payment_failed" });
  });

  it("gives retrying for 7 days after a failed renewal, then lapsed", () => {
    const failed = { ...paid, stripeStatus: "past_due" as const, renewalFailedAt: at("2026-11-30T07:00:00.000Z") };
    expect(planStatus("student", null, failed, at("2026-12-07T06:59:59.000Z")))
      .toEqual({ kind: "retrying", plan: "weekly", lapsesAt: at("2026-12-07T07:00:00.000Z") });
    expect(planStatus("student", null, failed, at("2026-12-07T07:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "payment_failed" });
  });

  it("gives a failed payment when Stripe ends the plan after its last retry", () => {
    const ended = { ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: at("2026-12-07T07:00:00.000Z") };
    expect(planStatus("student", null, ended, at("2026-12-07T07:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "payment_failed" });
    expect(planStatus("student", null, { ...ended, cancellationReason: "payment_failed" }, at("2026-12-07T07:00:00.000Z")))
      .toEqual({ kind: "lapsed", reason: "payment_failed" });
  });

  it("keeps renewing a plan whose cancel the student undid, whatever reason Stripe still holds", () => {
    const undone = { ...inFreeWeek, cancellationReason: "cancellation_requested" as const };
    expect(planStatus("student", null, undone, at("2026-11-23T06:05:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
  });

  it("gives a cancel when the plan is cancelled at once in the Stripe Dashboard", () => {
    const ended = { ...paid, stripeStatus: "canceled" as const, paidPeriodEndsAt: at("2026-11-25T12:00:00.000Z"), cancellationReason: "cancellation_requested" as const };
    expect(planStatus("student", null, ended, at("2026-11-25T12:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "cancelled" });
  });

  it("gives paid again once Stripe's retry of a failed renewal succeeds", () => {
    const recovered = { ...paid, stripeStatus: "active" as const, renewalFailedAt: at("2026-11-30T07:00:00.000Z") };
    expect(planStatus("student", null, recovered, at("2026-12-10T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "weekly" });
  });

  it("keeps a paid student who cancels until the paid period ends", () => {
    const cancelled = { ...paid, stripeStatus: "canceled" as const, cancelAtPeriodEnd: true };
    expect(planStatus("student", null, cancelled, at("2026-11-29T12:00:00.000Z")).kind).toBe("paid");
    expect(planStatus("student", null, cancelled, at("2026-11-30T06:00:00.000Z"))).toEqual({ kind: "lapsed", reason: "cancelled" });
  });

  it("reports the new plan after a plan switch and keeps the student paid", () => {
    expect(planStatus("student", null, { ...paid, plan: "monthly" }, at("2026-12-01T00:00:00.000Z"))).toEqual({ kind: "paid", plan: "monthly" });
  });

  it("gives admin to an admin, with or without a billing record", () => {
    expect(planStatus("admin", null, null, at("2026-11-12T00:00:00.000Z"))).toEqual({ kind: "admin" });
    expect(planStatus("admin", null, { ...paid, stripeStatus: "canceled" }, at("2027-06-01T00:00:00.000Z"))).toEqual({ kind: "admin" });
  });

  it("allows a weekly upload in the free week, paid, retrying, and admin, and refuses no plan and lapsed", () => {
    const statuses: PlanStatus[] = [
      { kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: false },
      { kind: "paid", plan: "monthly" },
      { kind: "retrying", plan: "weekly", lapsesAt: FREE_WEEK_ENDS },
      { kind: "admin" },
      { kind: "no_plan" },
      { kind: "lapsed", reason: "cancelled" },
    ];
    expect(statuses.map((status) => mayUploadForWeek(status, "2026-11-16"))).toEqual([true, true, true, true, false, false]);
  });

  it.each([
    ["a renewing paid plan", { kind: "paid", plan: "weekly" }, paid, true],
    ["a cancelled plan paid into next week", { kind: "paid", plan: "weekly" }, { ...paid, cancelAtPeriodEnd: true, paidPeriodEndsAt: at("2026-12-07T06:00:00.000Z") }, true],
    ["a cancelled plan whose paid period ends Sunday", { kind: "paid", plan: "weekly" },
      { ...paid, cancelAtPeriodEnd: true, paidPeriodEndsAt: at("2026-11-30T05:59:59.000Z") }, false],
    ["a retry that lapses after Monday starts", { kind: "retrying", plan: "weekly", lapsesAt: at("2026-11-30T06:00:01.000Z") }, paid, true],
    ["a retry that lapses before Monday", { kind: "retrying", plan: "weekly", lapsesAt: at("2026-11-29T18:00:00.000Z") }, paid, false],
    ["a no-card free week that covers the week", { kind: "free_week", endsAt: at("2026-12-07T06:00:00.000Z"), cardOnFile: false }, null, true],
    ["a no-card free week that ends on its Monday", { kind: "free_week", endsAt: at("2026-11-30T06:00:00.000Z"), cardOnFile: false }, null, false],
    ["a card-first free week's held week", { kind: "free_week", endsAt: at("2026-11-30T06:00:00.000Z"), cardOnFile: true }, inFreeWeek, false],
    ["a card-first free week's own full week", { kind: "free_week", endsAt: at("2026-12-07T06:00:00.000Z"), cardOnFile: true }, inFreeWeek, true],
    ["an admin", { kind: "admin" }, null, true],
  ] as const)("says whether the plan known now covers the week starting Mon, Nov 30, for %s", (_name, status, record, covers) => {
    expect(planCoversWeek(status, record, "2026-11-30")).toBe(covers);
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
    expect(planCoveredWeekStart({ kind: "lapsed", reason: "cancelled" }, record, "2026-11-30")).toBe(covered);
    expect(planCoveredWeekStart({ kind: "paid", plan: "weekly" }, record, "2026-11-30")).toBe(true);
  });

  it("ends a Stripe plan at deletion for the card-first free week, paid, and retrying, and not for admin, no plan, or lapsed", () => {
    const statuses: PlanStatus[] = [
      { kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: true },
      { kind: "paid", plan: "monthly" },
      { kind: "retrying", plan: "weekly", lapsesAt: FREE_WEEK_ENDS },
      { kind: "admin" },
      { kind: "no_plan" },
      { kind: "lapsed", reason: "cancelled" },
    ];
    expect(statuses.map((status) => deletionEndsStripePlan(status, paid))).toEqual([true, true, true, false, false, false]);
  });

  it("ends no Stripe plan at deletion in a free week with no billing record", () => {
    expect(deletionEndsStripePlan({ kind: "free_week", endsAt: FREE_WEEK_ENDS, cardOnFile: false }, null)).toBe(false);
  });
});

describe("held weekly schedule", () => {
  it("holds only the week after the free week, until the first charge succeeds", () => {
    const firstChargeRetrying: BillingRecord = { ...inFreeWeek, stripeStatus: "past_due" };
    expect(isHeldWeek(inFreeWeek, "2026-11-23")).toBe(true);
    expect(isHeldWeek(firstChargeRetrying, "2026-11-23")).toBe(true);
    expect(isHeldWeek(inFreeWeek, "2026-11-16")).toBe(false);
    expect(isHeldWeek(inFreeWeek, "2026-11-30")).toBe(false);
    expect(isHeldWeek(paid, "2026-11-23")).toBe(false);
  });

  it("holds nothing without a free week or a billing record", () => {
    expect(isHeldWeek({ ...paid, freeWeekEndsAt: null, firstChargeSucceeded: false }, "2026-11-23")).toBe(false);
    expect(isHeldWeek(null, "2026-11-23")).toBe(false);
  });
});
