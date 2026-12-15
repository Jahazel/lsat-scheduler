import { createHmac, randomBytes } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { sql } from "drizzle-orm";
import type { Session } from "next-auth";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { setStripeAdapter } from "../../src/lib/stripeApi";
import type { StripeSubscription } from "../../src/lib/stripeMessages";
import { FakeStripe, freeWeekSubscription, period, savePlan, unixSeconds } from "../fakeStripe";
import { setUpAppTestDatabase } from "./appTestDatabase";
import { expectUnexpectedFailure } from "./plannedAnswer";
import { finishDeletion } from "../../src/lib/accountDeletion";
import { createStudent } from "../../src/lib/studentRepository";
import { createApprovedAnalyticsSnapshot } from "../../src/lib/analyticsSnapshotRepository";
import type { Student } from "../../src/lib/types";

const state = vi.hoisted((): { session: Session | null } => ({ session: null }));
vi.mock("@/auth", () => ({ auth: async () => state.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => import("./fakeNavigation"));

import { hasPlanStarted, openStripeCheckout } from "../../src/app/onboarding/actions";
import OnboardingPage from "../../src/app/onboarding/page";
import DashboardPage from "../../src/app/dashboard/(this-week)/page";

const KEY = "sk_test_plan_choice_key";
const AUTH_SECRET = randomBytes(32).toString("hex");
const EMAIL_HASH_SECRET = randomBytes(32).toString("hex");
const SITE = "https://copy.drillmap.test";
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/";

let stripe: FakeStripe;
const races = {
  voidFailsOnce: false,
  endsAfterListing: [] as string[],
  finishesCheckoutBeforeListing: null as string | null,
  finishesCheckoutAfterListingSessions: false,
};

function startStripe() {
  stripe = new FakeStripe(KEY);
  // Stripe answers over the network, so two requests at once overlap.
  stripe.latencyMs = 5;
  stripe.intercept = async (call, answer) => {
    const [path] = call.path.split("?");
    if (call.method === "GET" && path === races.finishesCheckoutBeforeListing) stripe.finishOpenCheckoutsUnpaid();
    if (call.method === "POST" && /^invoices\/in_\w+\/void$/.test(path) && races.voidFailsOnce) {
      races.voidFailsOnce = false;
      return { status: 500, body: null };
    }
    if (call.method === "DELETE" && stripe.sessions.some(({ status }) => status === "open")) throw new Error("Cancelled a subscription after Checkout started");
    const reply = await answer();
    if (call.method === "GET" && path === "subscriptions") {
      for (const subscription of stripe.subscriptions) {
        if (races.endsAfterListing.includes(subscription.id)) subscription.status = "canceled";
      }
    }
    if (call.method === "GET" && path === "checkout/sessions" && races.finishesCheckoutAfterListingSessions) stripe.finishOpenCheckoutsUnpaid();
    return reply;
  };
  setStripeAdapter(stripe.adapter);
}

const PLAN_END = unixSeconds(new Date("2026-11-18T15:00:00Z"));
const RETRY_STARTED = new Date("2026-11-10T15:00:00Z");
const plan = (accountId: string, changes: Partial<StripeSubscription>) =>
  freeWeekSubscription("sub_maya", accountId, { customer: "cus_maya", trial_start: null, trial_end: null, items: period(PLAN_END), ...changes });
const freeWeek = (accountId: string) =>
  plan(accountId, { trial_start: unixSeconds(WEDNESDAY), trial_end: unixSeconds(FREE_WEEK_ENDS), items: period(unixSeconds(FREE_WEEK_ENDS)) });
const ENDED = unixSeconds(new Date("2026-11-01T06:00:00Z"));
const endedPlan = (accountId: string) => plan(accountId, { status: "canceled", ended_at: ENDED, items: period(ENDED) });

const heldSubscription = (id: string, customer: string, status: StripeSubscription["status"]) =>
  freeWeekSubscription(id, "", { customer, status, trial_start: null, trial_end: null });

const database = setUpAppTestDatabase();

const WEDNESDAY = new Date("2026-11-11T15:00:00Z");
const FREE_WEEK_ENDS = new Date("2026-11-23T06:00:00Z");

const profile: Student = {
  currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01",
  preferredPracticeTestDay: "SATURDAY", accommodationMultiplier: 1,
  dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 90, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 90, SUNDAY: 90 },
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(WEDNESDAY);
  vi.stubEnv("STRIPE_SECRET_KEY", KEY);
  vi.stubEnv("STRIPE_PRICE_WEEKLY", "price_weekly_test");
  vi.stubEnv("STRIPE_PRICE_MONTHLY", "price_monthly_test");
  vi.stubEnv("AUTH_SECRET", AUTH_SECRET);
  vi.stubEnv("EMAIL_HASH_SECRET", EMAIL_HASH_SECRET);
  vi.stubEnv("SITE_URL", SITE);
  startStripe();
  Object.assign(races, { voidFailsOnce: false, endsAfterListing: [], finishesCheckoutBeforeListing: null, finishesCheckoutAfterListingSessions: false });
  state.session = null;
  await database.owner.execute(sql`truncate accounts, security_log, used_free_weeks cascade`);
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setStripeAdapter(null);
});

async function onboardedStudent(email = "maya@example.test", role: "student" | "admin" = "student") {
  const account = await database.createAccountAsOwner({ email, name: "Maya", role });
  if (!account) throw new Error("Account fixture already exists");
  const student = await createStudent(account.id, profile);
  if (!student) throw new Error("Student fixture already exists");
  await createApprovedAnalyticsSnapshot(student.id, {
    status: "approved", weekOf: "2026-11-09", lrAccuracyByType: { Strengthen: 0.7 }, lrTopPriorityLogicTypes: [],
    rcAccuracyByType: { Law: 0.58, Comparative: 0.7, Science: 0.64, Humanities: 0.81, Art: 0.77 },
    approvedAt: WEDNESDAY, extraction: { source: "7sage_screenshot", extractedAt: WEDNESDAY },
    confirmation: { extractedValuesMatch: true, isLatestAnalytics: true, confirmedAt: WEDNESDAY },
  });
  state.session = { user: { id: account.id, role, email, name: "Maya" }, expires: "2099-01-01" };
  return { accountId: account.id, studentId: student.id };
}

const emailHash = (email: string) => createHmac("sha256", EMAIL_HASH_SECRET).update(email).digest("hex");
const onboarding = async (searchParams: Record<string, string> = {}) =>
  renderToStaticMarkup(await OnboardingPage({ searchParams: Promise.resolve(searchParams) }));
const billingRows = async () => (await database.owner.execute(sql`select account_id from billing_records`)).rows;
const usedFreeWeekRows = async () => (await database.owner.execute(sql`select email_hash from used_free_weeks`)).rows;
const scheduleRows = async () => (await database.owner.execute(sql`select id from weekly_schedules`)).rows;

it("starts Checkout with a free week that ends at Monday 00:00 in Chicago, on the Account's own Stripe customer", async () => {
  const { accountId } = await onboardedStudent();

  await expect(openStripeCheckout("monthly")).resolves.toEqual({ checkoutUrl: `${CHECKOUT_URL}cs_test1` });

  expect(stripe.customers).toEqual([{ id: "cus_test1", email: "maya@example.test", metadata: { account_id: accountId } }]);
  expect(stripe.sessions).toHaveLength(1);
  expect(stripe.sessions[0].form).toEqual({
    mode: "subscription",
    customer: "cus_test1",
    "line_items[0][price]": "price_monthly_test",
    "line_items[0][quantity]": "1",
    payment_method_collection: "always",
    client_reference_id: accountId,
    "subscription_data[metadata][account_id]": accountId,
    "subscription_data[trial_end]": String(FREE_WEEK_ENDS.getTime() / 1000),
    "managed_payments[enabled]": "true",
    expires_at: String(new Date("2026-11-12T06:00:00Z").getTime() / 1000),
    success_url: `${SITE}/onboarding?checkout=done`,
    cancel_url: `${SITE}/onboarding?checkout=closed&plan=monthly`,
  });
});

it("closes the Account's open Checkout session before it opens another, on the same Stripe customer", async () => {
  await onboardedStudent();
  await openStripeCheckout("weekly");
  await openStripeCheckout("monthly");

  expect(stripe.customers).toHaveLength(1);
  expect(stripe.sessions.map(({ status, customer }) => ({ status, customer })))
    .toEqual([{ status: "expired", customer: "cus_test1" }, { status: "open", customer: "cus_test1" }]);
});

it("lets two clicks at the same moment leave one open Checkout session", async () => {
  await onboardedStudent();
  await Promise.all([openStripeCheckout("weekly"), openStripeCheckout("weekly")]);

  expect(stripe.customers).toHaveLength(1);
  expect(stripe.sessions.filter(({ status }) => status === "open")).toHaveLength(1);
});

it("starts no second Checkout while Stripe holds a plan whose message has not arrived, and shows Starting your plan", async () => {
  await onboardedStudent();
  await openStripeCheckout("weekly");
  stripe.putSubscription(heldSubscription("sub_test1", "cus_test1", "trialing"));

  await expect(openStripeCheckout("monthly")).rejects.toThrow("redirect:/onboarding?checkout=done");
  expect(stripe.sessions).toHaveLength(1);
});

it("shows Starting your plan when the student finishes an older Checkout just before the open sessions are closed, and voids none of its invoices", async () => {
  await onboardedStudent();
  await openStripeCheckout("weekly");
  races.finishesCheckoutBeforeListing = "checkout/sessions";

  await expect(openStripeCheckout("monthly")).rejects.toThrow("redirect:/onboarding?checkout=done");

  expect(stripe.sessions.map(({ status }) => status)).toEqual(["complete"]);
  expect(stripe.subscriptions.map(({ status }) => status)).toEqual(["incomplete"]);
  expect(stripe.invoices.map(({ status }) => status)).toEqual(["open"]);
});

it("shows Starting your plan when the student finishes an older Checkout between the listing and its closing, and voids none of its invoices", async () => {
  await onboardedStudent();
  await openStripeCheckout("weekly");
  races.finishesCheckoutAfterListingSessions = true;

  await expect(openStripeCheckout("monthly")).rejects.toThrow("redirect:/onboarding?checkout=done");

  expect(stripe.sessions.map(({ status }) => status)).toEqual(["complete"]);
  expect(stripe.invoices.map(({ status }) => status)).toEqual(["open"]);
});

it("closes an older Checkout before it reads the student's plans, so finishing it later voids no invoice", async () => {
  await onboardedStudent();
  await openStripeCheckout("weekly");
  races.finishesCheckoutBeforeListing = "invoices";

  await expect(openStripeCheckout("monthly")).resolves.toEqual({ checkoutUrl: `${CHECKOUT_URL}cs_test2` });

  expect(stripe.sessions.map(({ status }) => status)).toEqual(["expired", "open"]);
  expect(stripe.subscriptions).toEqual([]);
  expect(stripe.invoices).toEqual([]);
});

it.each([
  ["at least 31 minutes on", "2026-11-12T05:50:00Z", "2026-11-12T06:21:00Z"],
  ["at most 23 hours on, on the day the clocks go back", "2027-11-07T05:30:00Z", "2027-11-08T04:30:00Z"],
])("closes a Checkout session at the next Chicago midnight, %s", async (_name, now, expires) => {
  await onboardedStudent();
  vi.setSystemTime(new Date(now));
  await openStripeCheckout("weekly");

  expect(stripe.sessions[0].form["expires_at"]).toBe(String(new Date(expires).getTime() / 1000));
});

it("starts Checkout with no free week for an email in the used free week list", async () => {
  await onboardedStudent();
  await database.owner.execute(sql`insert into used_free_weeks (email_hash, used_on) values (${emailHash("maya@example.test")}, current_date - 300)`);

  await openStripeCheckout("weekly");

  expect(stripe.sessions[0].form).not.toHaveProperty(["subscription_data[trial_end]"]);
  expect(stripe.sessions[0].form["line_items[0][price]"]).toBe("price_weekly_test");
  const page = await onboarding();
  expect(page).toContain("Your plan starts today. This email already had a free week.");
  expect(page).toContain("Wed, Nov 18");
});

it("gives no free week while an old used free week row waits for the daily cleanup", async () => {
  await onboardedStudent();
  await database.owner.execute(sql`
    insert into used_free_weeks (email_hash, used_on) values (${emailHash("maya@example.test")}, current_date - interval '12 months' - interval '1 day')
  `);

  await openStripeCheckout("weekly");

  expect(stripe.sessions[0].form).not.toHaveProperty(["subscription_data[trial_end]"]);
});

it("still refuses a second free week after AUTH_SECRET changes", async () => {
  const { accountId } = await onboardedStudent();
  await database.owner.execute(sql`update accounts set deleting_since = now() where id = ${accountId}::uuid`);
  await database.owner.execute(sql`insert into used_free_weeks (email_hash, used_on) values (${emailHash("maya@example.test")}, current_date - 3)`);
  expect(await finishDeletion(accountId, "/account")).toBe("deleted");

  vi.stubEnv("AUTH_SECRET", randomBytes(32).toString("hex"));
  await onboardedStudent();
  await openStripeCheckout("weekly");

  expect(stripe.sessions[0].form).not.toHaveProperty(["subscription_data[trial_end]"]);
});

it("starts Checkout with no free week for a lapsed student, on their Stripe customer", async () => {
  const { accountId } = await onboardedStudent();
  await savePlan(stripe, endedPlan(accountId), [1000]);

  await openStripeCheckout("weekly");

  expect(stripe.sessions[0].form).not.toHaveProperty(["subscription_data[trial_end]"]);
  expect(stripe.sessions[0].form["customer"]).toBe("cus_maya");
  expect(stripe.customers).toEqual([]);
  expect(Object.fromEntries(["success_url", "cancel_url"].map((key) => [key, stripe.sessions[0].form[key]]))).toEqual({
    success_url: `${SITE}/dashboard/upload?checkout=done`,
    cancel_url: `${SITE}/dashboard/upload?checkout=closed&plan=weekly`,
  });
  await expect(onboarding()).rejects.toThrow("redirect:/dashboard/upload");
});

it("sends a lapsed student whose new plan Stripe holds back to Starting your plan on the weekly upload page", async () => {
  const { accountId } = await onboardedStudent();
  await savePlan(stripe, endedPlan(accountId), [1000]);
  stripe.putSubscription(heldSubscription("sub_restart", "cus_maya", "active"));

  await expect(openStripeCheckout("weekly")).rejects.toThrow("redirect:/dashboard/upload?checkout=done");
  expect(stripe.sessions).toEqual([]);
});

it.each(["past_due", "unpaid", "paused"] as const)("cancels a lapsed student's old %s plan before a restart's Checkout starts", async (status) => {
  const { accountId } = await onboardedStudent();
  await database.writeBillingRecordAsOwner(accountId, {
    stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_old", stripeStatus: "past_due", renewalFailedAt: new Date("2026-11-01T15:00:00Z"),
  });
  stripe.putSubscription(heldSubscription("sub_old", "cus_maya", status));
  stripe.putSubscription(heldSubscription("sub_older", "cus_maya", "canceled"));

  await expect(openStripeCheckout("weekly")).resolves.toEqual({ checkoutUrl: `${CHECKOUT_URL}cs_test1` });

  expect(stripe.subscriptions.map(({ id, status }) => [id, status])).toEqual([["sub_old", "canceled"], ["sub_older", "canceled"]]);
  expect(stripe.sessions.map(({ status }) => status)).toEqual(["open"]);
});

it("voids the open invoice of a lapsed student's old plan when a restart cancels it, so the student cannot pay it", async () => {
  const { accountId } = await onboardedStudent();
  await database.writeBillingRecordAsOwner(accountId, {
    stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_old", stripeStatus: "past_due", renewalFailedAt: new Date("2026-11-01T15:00:00Z"),
  });
  stripe.putSubscription(heldSubscription("sub_old", "cus_maya", "past_due"));
  stripe.invoices.push(
    { id: "in_failed", customer: "cus_maya", subscription: "sub_old", status: "open", amount_paid: 0 },
    { id: "in_paid", customer: "cus_maya", subscription: "sub_old", status: "paid", amount_paid: 2999 },
  );

  await expect(openStripeCheckout("weekly")).resolves.toEqual({ checkoutUrl: `${CHECKOUT_URL}cs_test1` });

  expect(stripe.invoices.map(({ id, status }) => [id, status])).toEqual([["in_failed", "void"], ["in_paid", "paid"]]);
});

it("voids the old plan's open invoice on the next try when voiding failed after the cancel", async () => {
  const { accountId } = await onboardedStudent();
  await database.writeBillingRecordAsOwner(accountId, {
    stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_old", stripeStatus: "past_due", renewalFailedAt: new Date("2026-11-01T15:00:00Z"),
  });
  stripe.putSubscription(heldSubscription("sub_old", "cus_maya", "past_due"));
  stripe.invoices.push({ id: "in_failed", customer: "cus_maya", subscription: "sub_old", status: "open", amount_paid: 0 });
  races.voidFailsOnce = true;

  await expectUnexpectedFailure(database, openStripeCheckout("weekly"), "StripeRequestFailed");
  expect(stripe.subscriptions.map(({ status }) => status)).toEqual(["canceled"]);
  await expect(openStripeCheckout("weekly")).resolves.toEqual({ checkoutUrl: `${CHECKOUT_URL}cs_test1` });

  expect(stripe.invoices.map(({ id, status }) => [id, status])).toEqual([["in_failed", "void"]]);
});

it("starts Checkout without the failure notice when Stripe ends the old plan just before the restart cancels it", async () => {
  const { accountId } = await onboardedStudent();
  await database.writeBillingRecordAsOwner(accountId, {
    stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_old", stripeStatus: "past_due", renewalFailedAt: new Date("2026-11-01T15:00:00Z"),
  });
  stripe.putSubscription(heldSubscription("sub_old", "cus_maya", "past_due"));
  stripe.invoices.push({ id: "in_failed", customer: "cus_maya", subscription: "sub_old", status: "open", amount_paid: 0 });
  races.endsAfterListing = ["sub_old"];

  await expect(openStripeCheckout("weekly")).resolves.toEqual({ checkoutUrl: `${CHECKOUT_URL}cs_test1` });

  expect(stripe.invoices.map(({ id, status }) => [id, status])).toEqual([["in_failed", "void"]]);
});

it("keeps a lapsed student's old plan that a late retry paid, and shows Starting your plan until its message arrives", async () => {
  const { accountId } = await onboardedStudent();
  await database.writeBillingRecordAsOwner(accountId, {
    stripeCustomerId: "cus_maya", stripeSubscriptionId: "sub_old", stripeStatus: "past_due", renewalFailedAt: new Date("2026-11-01T15:00:00Z"),
  });
  stripe.putSubscription(heldSubscription("sub_old", "cus_maya", "active"));

  await expect(openStripeCheckout("weekly")).rejects.toThrow("redirect:/dashboard/upload?checkout=done");
  expect(stripe.subscriptions.map(({ id, customer, status }) => ({ id, customer, status }))).toEqual([{ id: "sub_old", customer: "cus_maya", status: "active" }]);
  expect(stripe.sessions).toEqual([]);
});

it.each([
  ["in the free week", (accountId: string) => savePlan(stripe, freeWeek(accountId))],
  ["on a paid plan", (accountId: string) => savePlan(stripe, plan(accountId, { status: "active" }), [1000])],
  ["retrying a renewal", (accountId: string) => savePlan(stripe, plan(accountId, {
    status: "past_due", latest_invoice: { created: unixSeconds(RETRY_STARTED), status_transitions: { finalized_at: unixSeconds(RETRY_STARTED) } },
  }), [1000])],
])("refuses Checkout for a student %s and starts nothing on Stripe", async (_name, startPlan) => {
  const { accountId } = await onboardedStudent();
  await startPlan(accountId);

  await expect(openStripeCheckout("weekly")).rejects.toThrow("redirect:/dashboard");
  await expect(onboarding()).rejects.toThrow("redirect:/dashboard");
  expect(stripe.sessions).toEqual([]);
});

it("refuses Checkout for an admin, a visitor with no session, and an Account that has not saved onboarding", async () => {
  await expect(openStripeCheckout("weekly")).rejects.toThrow("redirect:/login");
  await onboardedStudent("admin@example.test", "admin");
  await expect(openStripeCheckout("weekly")).rejects.toThrow("redirect:/dashboard");
  await expect(onboarding()).rejects.toThrow("redirect:/dashboard");

  const fresh = await database.createAccountAsOwner({ email: "new@example.test", name: "New" });
  if (!fresh) throw new Error("Account fixture already exists");
  state.session = { user: { id: fresh.id, role: "student", email: "new@example.test", name: "New" }, expires: "2099-01-01" };
  await expect(openStripeCheckout("weekly")).rejects.toThrow("redirect:/onboarding");
  expect(stripe.sessions).toEqual([]);
});

it("answers an unknown plan or a Stripe failure with the failure notice, saving nothing", async () => {
  await onboardedStudent();
  await expectUnexpectedFailure(database, openStripeCheckout("yearly"), "Error");
  stripe.down = true;
  await expectUnexpectedFailure(database, openStripeCheckout("weekly"), "StripeRequestFailed");
  expect(await billingRows()).toEqual([]);
});

it.each([
  ["missing", ""],
  ["refused by Stripe", "sk_test_revoked_key"],
])("answers Checkout with the failure notice and logs StripeKeyProblem when the Stripe key is %s", async (_problem, key) => {
  await onboardedStudent();
  vi.stubEnv("STRIPE_SECRET_KEY", key);

  await expectUnexpectedFailure(database, openStripeCheckout("weekly"), "StripeKeyProblem");
  expect(stripe.customers).toEqual([]);
  expect(stripe.sessions).toEqual([]);
  expect(await billingRows()).toEqual([]);
});

it("shows a new student plan choice as onboarding's last step and builds no weekly schedule until Stripe confirms the plan", async () => {
  const { accountId } = await onboardedStudent();

  const page = await onboarding();
  expect(page).toContain("Pick your plan");
  expect(page).toMatch(/data-pinned-bar[^>]*>[^]*By continuing, you agree your plan renews each week until you cancel\.[^]*Add card on Stripe/);
  expect(page).toContain("Sunday, Nov 22");
  expect(page).toContain("Mon, Nov 23");
  await expect(DashboardPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect:/onboarding");
  expect(await scheduleRows()).toEqual([]);
  await expect(hasPlanStarted()).resolves.toBe(false);

  await savePlan(stripe, freeWeek(accountId));
  await expect(hasPlanStarted()).resolves.toBe(true);
  await expect(onboarding({ checkout: "done" })).rejects.toThrow("redirect:/dashboard");
  await DashboardPage({ searchParams: Promise.resolve({}) });
  expect(await scheduleRows()).toHaveLength(1);
});

it("returns from a closed Checkout to plan choice with the last plan picked, and nothing started", async () => {
  await onboardedStudent();
  await openStripeCheckout("monthly");

  const page = await onboarding({ checkout: "closed", plan: "monthly" });

  expect(page).toContain("You didn’t add a card.");
  expect(page).toContain('checked="" value="monthly"');
  expect(await billingRows()).toEqual([]);
  expect(await usedFreeWeekRows()).toEqual([]);
  expect(await scheduleRows()).toEqual([]);
});

it("shows Starting your plan after Checkout until Stripe confirms, and changes no billing state on the way back", async () => {
  await onboardedStudent();

  expect(await onboarding({ checkout: "done" })).toContain("Starting your plan…");
  expect(await billingRows()).toEqual([]);
});
