import { execFile } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { billingResyncReport, resyncBillingRecords } from "../../src/lib/stripeMessages";
import { setStripeAdapter } from "../../src/lib/stripeApi";
import type { StripeSubscription } from "../../src/lib/stripeMessages";
import { FakeStripe, FREE_WEEK_END, period, freeWeekSubscription } from "../fakeStripe";
import { setUpAppTestDatabase } from "./appTestDatabase";

const KEY = "sk_test_resync_key";
const EMAIL_HASH_SECRET = "billing-resync-test-secret-0123456789";
const PERIOD_END = FREE_WEEK_END + 7 * 86_400;
const PAGE_SIZE = 2;

let stripe: FakeStripe;

const database = setUpAppTestDatabase();

beforeEach(async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", KEY);
  vi.stubEnv("EMAIL_HASH_SECRET", EMAIL_HASH_SECRET);
  stripe = new FakeStripe(KEY);
  stripe.pageSize = PAGE_SIZE;
  setStripeAdapter(stripe.adapter);
  await database.owner.execute(sql`truncate accounts, stripe_messages, deletion_list, used_free_weeks cascade`);
});
afterAll(() => {
  vi.unstubAllEnvs();
  setStripeAdapter(null);
});

async function account(email: string, role: "student" | "admin" = "student") {
  const created = await database.createAccountAsOwner({ email, name: email, role });
  if (!created) throw new Error("Account fixture already exists");
  return created.id;
}

const paidMonthly = (id: string, owner: string, changes: Partial<StripeSubscription> = {}) => freeWeekSubscription(id, owner, {
  status: "active", trial_start: null, trial_end: null, items: period(PERIOD_END, "month", FREE_WEEK_END),
  ...changes,
});

const records = async () => (await database.owner.execute(sql`
  select account_id, stripe_customer_id, stripe_subscription_id, plan, stripe_status, free_week_ends_at, paid_period_ends_at,
    first_charge_succeeded, renewal_failed_at, cancel_at_period_end, cancellation_reason
  from billing_records order by account_id
`)).rows;

it("saves every Account's plan as Stripe holds it now, leaves out deleted and admin Accounts, and a second run changes nothing", async () => {
  const stale = await account("stale@example.test");
  const started = await account("started@example.test");
  const unchanged = await account("unchanged@example.test");
  const admin = await account("admin@example.test", "admin");
  await database.writeBillingRecordAsOwner(stale, {
    stripeCustomerId: "cus_stale", stripeSubscriptionId: "sub_stale", stripeStatus: "trialing", firstChargeSucceeded: false,
    freeWeekEndsAt: new Date(FREE_WEEK_END * 1000), paidPeriodEndsAt: new Date(FREE_WEEK_END * 1000),
  });
  stripe.putSubscription(freeWeekSubscription("sub_stale", stale, { status: "canceled", ended_at: FREE_WEEK_END - 86_400 }));
  stripe.putSubscription(paidMonthly("sub_started", started));
  stripe.setPaidInvoices("sub_started", [2999]);
  stripe.putSubscription(freeWeekSubscription("sub_unchanged", unchanged));
  const deleted = randomUUID();
  await database.owner.execute(sql`insert into deletion_list (account_id, email_hash) values (${deleted}, repeat('a', 64))`);
  stripe.putSubscription(paidMonthly("sub_deleted", deleted));
  stripe.putSubscription(paidMonthly("sub_admin", admin));

  const first = await resyncBillingRecords(database.owner, KEY);

  expect(first).toEqual({ listed: 5, saved: 3, leftOut: 2, unknownPrice: [], notInStripe: 0 });
  expect(stripe.requests.filter((request) => request.startsWith("DELETE"))).toEqual([]);
  const saved = await records();
  expect(saved).toEqual([
    {
      account_id: stale, stripe_customer_id: "cus_stale", stripe_subscription_id: "sub_stale", plan: "weekly", stripe_status: "canceled",
      free_week_ends_at: expect.any(String), paid_period_ends_at: expect.any(String),
      first_charge_succeeded: false, renewal_failed_at: null, cancel_at_period_end: false, cancellation_reason: null,
    },
    {
      account_id: started, stripe_customer_id: "cus_started", stripe_subscription_id: "sub_started", plan: "monthly", stripe_status: "active",
      free_week_ends_at: null, paid_period_ends_at: expect.any(String),
      first_charge_succeeded: true, renewal_failed_at: null, cancel_at_period_end: false, cancellation_reason: null,
    },
    {
      account_id: unchanged, stripe_customer_id: "cus_unchanged", stripe_subscription_id: "sub_unchanged", plan: "weekly",
      stripe_status: "trialing", free_week_ends_at: expect.any(String), paid_period_ends_at: expect.any(String),
      first_charge_succeeded: false, renewal_failed_at: null, cancel_at_period_end: false, cancellation_reason: null,
    },
  ].sort((a, b) => a.account_id.localeCompare(b.account_id)));
  const [{ ended }] = (await database.owner.execute<{ ended: boolean }>(sql`
    select paid_period_ends_at = to_timestamp(${FREE_WEEK_END - 86_400}) as ended from billing_records where account_id = ${stale}
  `)).rows;
  expect(ended).toBe(true);

  expect(await resyncBillingRecords(database.owner, KEY)).toEqual(first);
  expect(await records()).toEqual(saved);
});

it("keeps an Account's newest plan whatever order Stripe lists its subscriptions in", async () => {
  const maya = await account("maya@example.test");
  stripe.putSubscription(freeWeekSubscription("sub_old", maya, {
    customer: "cus_maya", status: "canceled", created: 1_793_000_000, ended_at: 1_793_300_000,
  }));
  stripe.putSubscription(paidMonthly("sub_new", maya, { customer: "cus_maya", created: 1_793_500_000 }));
  stripe.setPaidInvoices("sub_new", [2999]);

  expect(await resyncBillingRecords(database.owner, KEY)).toEqual({ listed: 2, saved: 1, leftOut: 1, unknownPrice: [], notInStripe: 0 });
  expect(await records()).toEqual([expect.objectContaining({ stripe_subscription_id: "sub_new", stripe_status: "active" })]);

  await database.owner.execute(sql`truncate billing_records`);
  await database.writeBillingRecordAsOwner(maya, { stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_old" });
  expect(await resyncBillingRecords(database.owner, KEY)).toEqual({ listed: 2, saved: 1, leftOut: 1, unknownPrice: [], notInStripe: 0 });
  expect(await records()).toEqual([expect.objectContaining({ stripe_subscription_id: "sub_new", stripe_status: "active" })]);
});

it("skips a subscription whose price is not Weekly or Monthly, names it, and resyncs the rest", async () => {
  const yearly = await account("yearly@example.test");
  const maya = await account("maya@example.test");
  stripe.putSubscription(paidMonthly("sub_yearly", yearly, {
    created: 1_793_500_000,
    items: period(PERIOD_END, "year", FREE_WEEK_END),
  }));
  stripe.putSubscription(freeWeekSubscription("sub_maya", maya));

  const counts = await resyncBillingRecords(database.owner, KEY);

  expect(counts).toEqual({ listed: 2, saved: 1, leftOut: 0, unknownPrice: ["sub_yearly"], notInStripe: 0 });
  expect(await records()).toEqual([expect.objectContaining({ account_id: maya, stripe_subscription_id: "sub_maya" })]);
  expect(billingResyncReport(counts)).toBe("Stripe subscriptions: 2. Billing records saved: 1. Left out: 0. "
    + "Skipped for a price that is not Weekly or Monthly: 1 (sub_yearly). Billing records Stripe does not list: 0.\n");
});

it("takes a failing renewal's date from Stripe, not from the restored record", async () => {
  const maya = await account("maya@example.test");
  const renewalFailed = FREE_WEEK_END + 14 * 86_400;
  await database.writeBillingRecordAsOwner(maya, {
    stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_maya", stripeStatus: "past_due", renewalFailedAt: new Date(FREE_WEEK_END * 1000),
  });
  stripe.putSubscription(freeWeekSubscription("sub_maya", maya, {
    status: "past_due", latest_invoice: { created: renewalFailed, status_transitions: { finalized_at: renewalFailed } },
  }));
  stripe.setPaidInvoices("sub_maya", [1000]);

  await resyncBillingRecords(database.owner, KEY);

  const [{ failed }] = (await database.owner.execute<{ failed: boolean }>(sql`
    select renewal_failed_at = to_timestamp(${renewalFailed}) as failed from billing_records
  `)).rows;
  expect(failed).toBe(true);
});

it("counts a billing record whose subscription Stripe does not list, and leaves it as it was", async () => {
  const lost = await account("lost@example.test");
  await database.writeBillingRecordAsOwner(lost, { stripeCustomerId: "cus_lost", stripeSubscriptionId: "sub_lost" });
  const before = await records();

  expect(await resyncBillingRecords(database.owner, KEY)).toEqual({ listed: 0, saved: 0, leftOut: 0, unknownPrice: [], notInStripe: 1 });
  expect(await records()).toEqual(before);
});

it("saves nothing when Stripe fails, so the run can start again", async () => {
  const maya = await account("maya@example.test");
  stripe.putSubscription(freeWeekSubscription("sub_maya", maya));
  stripe.down = true;

  await expect(resyncBillingRecords(database.owner, KEY)).rejects.toThrow("Stripe answered 500");
  expect(await records()).toEqual([]);
});

const usedFreeWeeks = async () =>
  (await database.owner.execute(sql`select email_hash, used_on from used_free_weeks order by email_hash`)).rows;
const hashOf = (email: string) => createHmac("sha256", EMAIL_HASH_SECRET).update(email).digest("hex");
const FREE_WEEK_START_DAY = new Date((FREE_WEEK_END - 7 * 86_400) * 1000).toISOString().slice(0, 10);

it("adds the used free week row, dated by the free week's start, for each Account whose plan is in or had a free week", async () => {
  const trialing = await account("trialing@example.test");
  const paidAfter = await account("paid-after@example.test");
  const switched = await account("switched@example.test");
  const neverFree = await account("never-free@example.test");
  stripe.putSubscription(freeWeekSubscription("sub_trialing", trialing));
  stripe.putSubscription(freeWeekSubscription("sub_paid_after", paidAfter, { status: "active" }));
  stripe.setPaidInvoices("sub_paid_after", [1000]);
  stripe.putSubscription(freeWeekSubscription("sub_switched_old", switched, {
    customer: "cus_switched", status: "canceled", created: 1_793_000_000, ended_at: 1_793_300_000,
  }));
  stripe.putSubscription(paidMonthly("sub_switched_new", switched, { customer: "cus_switched", created: 1_793_500_000 }));
  stripe.setPaidInvoices("sub_switched_new", [2999]);
  stripe.putSubscription(paidMonthly("sub_never_free", neverFree));
  stripe.setPaidInvoices("sub_never_free", [2999]);

  await resyncBillingRecords(database.owner, KEY);

  const expected = ["trialing@example.test", "paid-after@example.test", "switched@example.test"]
    .map((email) => ({ email_hash: hashOf(email), used_on: FREE_WEEK_START_DAY }))
    .sort((a, b) => a.email_hash.localeCompare(b.email_hash));
  expect(await usedFreeWeeks()).toEqual(expected);
  await resyncBillingRecords(database.owner, KEY);
  expect(await usedFreeWeeks()).toEqual(expected);
});

it("adds no used free week row for an admin's or a deleted Account's plan", async () => {
  const admin = await account("admin@example.test", "admin");
  stripe.putSubscription(freeWeekSubscription("sub_admin", admin));
  const deleted = randomUUID();
  await database.owner.execute(sql`insert into deletion_list (account_id, email_hash) values (${deleted}, repeat('a', 64))`);
  stripe.putSubscription(freeWeekSubscription("sub_deleted", deleted));

  await resyncBillingRecords(database.owner, KEY);

  expect(await usedFreeWeeks()).toEqual([]);
});

function runScript(env: Record<string, string>) {
  return new Promise<{ code: number; output: string }>((resolve) => {
    execFile(process.execPath, ["--import", "tsx", "scripts/resync-billing.mts"], {
      env: { PATH: process.env.PATH, NODE_ENV: "test", ...env }, timeout: 15000,
    }, (error, stdout, stderr) => resolve({ code: typeof error?.code === "number" ? error.code : 0, output: stdout + stderr }));
  });
}

it("refuses to run without a Stripe key", async () => {
  expect(await runScript({ DATABASE_URL: database.ownerSetting })).toEqual({ code: 1, output: "STRIPE_SECRET_KEY is not set.\n" });
});

it("refuses to run without EMAIL_HASH_SECRET, which keys the used free week list", async () => {
  expect(await runScript({ DATABASE_URL: database.ownerSetting, STRIPE_SECRET_KEY: KEY })).toEqual({ code: 1, output: "EMAIL_HASH_SECRET is not set.\n" });
});

it("refuses a database host that is not local or an approved copy", async () => {
  expect(await runScript({ DATABASE_URL: "postgres://owner@db.example.com/drillmap", STRIPE_SECRET_KEY: KEY }))
    .toEqual({ code: 1, output: expect.stringMatching(/^Refusing database host db\.example\.com: not an allowed host\./) });
});
