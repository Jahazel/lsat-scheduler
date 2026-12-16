import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { setStripeAdapter } from "../../src/lib/stripeApi";
import { saveStripeSubscription } from "../../src/lib/stripeMessages";
import { FakeStripe, StripeRefuses, unixSeconds } from "../fakeStripe";
import { setUpAppTestDatabase } from "./appTestDatabase";

const KEY = "sk_test_fake_stripe_key";
const DAY_MS = 86_400_000;
let stripe: FakeStripe;
let accountId: string;

const database = setUpAppTestDatabase();

beforeEach(async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", KEY);
  stripe = new FakeStripe(KEY);
  setStripeAdapter(stripe.adapter);
  await database.owner.execute(sql`truncate accounts, stripe_messages cascade`);
  const account = await database.createAccountAsOwner({ email: "maya@example.test", name: "Maya" });
  if (!account) throw new Error("Account fixture already exists");
  accountId = account.id;
});
afterAll(() => {
  vi.unstubAllEnvs();
  setStripeAdapter(null);
});

const inSeconds = (date: Date) => new Date(unixSeconds(date) * 1000);
const records = async () => (await database.owner.execute(sql`
  select stripe_status, paid_period_ends_at, renewal_failed_at, cancel_at_period_end, cancellation_reason from billing_records
`)).rows.map((row) => ({
  ...row,
  paid_period_ends_at: row.paid_period_ends_at === null ? null : new Date(String(row.paid_period_ends_at)),
  renewal_failed_at: row.renewal_failed_at === null ? null : new Date(String(row.renewal_failed_at)),
}));

it("saves each change the fake Stripe makes to a paid plan, and the fake refuses a change Stripe would not send", async () => {
  const now = new Date();
  const failedAt = new Date(now.getTime() - 3 * DAY_MS);
  const { id } = stripe.finishWeeklyCheckout({ accountId, customer: "cus_maya", now });

  expect(await saveStripeSubscription(id)).toEqual({ kind: "saved" });
  expect(await records()).toEqual([expect.objectContaining({
    stripe_status: "active", paid_period_ends_at: new Date(inSeconds(now).getTime() + 7 * DAY_MS),
  })]);
  expect(() => stripe.stopRetrying(id)).toThrow(StripeRefuses);
  expect(() => stripe.endPlan(id, now)).toThrow(StripeRefuses);

  stripe.failRenewal(id, failedAt);
  await saveStripeSubscription(id);
  expect(await records()).toEqual([expect.objectContaining({ stripe_status: "past_due", renewal_failed_at: inSeconds(failedAt) })]);

  stripe.stopRetrying(id);
  await saveStripeSubscription(id);
  expect(await records()).toEqual([expect.objectContaining({ stripe_status: "unpaid", paid_period_ends_at: inSeconds(failedAt) })]);

  expect(() => stripe.failRenewal(id, now)).toThrow(StripeRefuses);
  expect(() => stripe.cancelAtPeriodEnd(id)).toThrow(StripeRefuses);
  expect(() => stripe.endPlan(id, now)).toThrow(StripeRefuses);
});

it("saves a paid plan's cancel and Stripe's end of it", async () => {
  const now = new Date();
  const { id } = stripe.finishWeeklyCheckout({ accountId, customer: "cus_maya", now });

  stripe.cancelAtPeriodEnd(id);
  await saveStripeSubscription(id);
  expect(await records()).toEqual([expect.objectContaining({ stripe_status: "active", cancel_at_period_end: true, cancellation_reason: "cancellation_requested" })]);
  expect(() => stripe.cancelAtPeriodEnd(id)).toThrow(StripeRefuses);

  stripe.endPlan(id, now);
  await saveStripeSubscription(id);
  expect(await records()).toEqual([expect.objectContaining({
    stripe_status: "canceled", paid_period_ends_at: inSeconds(now), cancellation_reason: "cancellation_requested",
  })]);
});
