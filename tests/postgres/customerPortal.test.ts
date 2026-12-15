import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { openCustomerPortalSession } from "../../src/lib/billingRepository";
import { setStripeAdapter } from "../../src/lib/stripeApi";
import { FakeStripe, freeWeekSubscription, savePlan } from "../fakeStripe";
import { setUpAppTestDatabase } from "./appTestDatabase";

const KEY = "sk_test_portal_key";
let stripe: FakeStripe;

const database = setUpAppTestDatabase();

beforeEach(async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", KEY);
  vi.stubEnv("SITE_URL", "https://drillmap.example");
  stripe = new FakeStripe(KEY);
  setStripeAdapter(stripe.adapter);
  await database.owner.execute(sql`truncate accounts cascade`);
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

const paidWeekly = (id: string, accountId: string) => freeWeekSubscription(id, accountId, { status: "active", trial_start: null, trial_end: null });

it.each([
  ["account", "https://drillmap.example/account"],
  ["this_week", "https://drillmap.example/dashboard"],
] as const)("opens the student's own Customer Portal session, which returns to the page that opened it (%s)", async (from, returnUrl) => {
  const maya = await account("maya@example.test");
  await savePlan(stripe, paidWeekly("sub_maya", maya), [1000]);
  await savePlan(stripe, paidWeekly("sub_ana", await account("ana@example.test")), [1000]);

  expect(await openCustomerPortalSession(maya, from)).toBe("https://billing.stripe.com/p/session/test_cus_maya");
  expect(stripe.portalSessionForms).toEqual([
    { customer: "cus_maya", return_url: returnUrl },
  ]);
});

it("opens none for an admin, a student with no plan, or an Account that does not exist", async () => {
  const admin = await account("admin@example.test", "admin");
  await database.writeBillingRecordAsOwner(admin, { stripeCustomerId: "cus_admin" });
  const noPlan = await account("new@example.test");

  for (const id of [admin, noPlan, "00000000-0000-4000-8000-000000000000", "not-an-id"]) {
    expect(await openCustomerPortalSession(id, "account")).toBeNull();
  }
  expect(stripe.requests).toEqual([]);
});
