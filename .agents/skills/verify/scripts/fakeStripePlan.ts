import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { findAccountByEmail } from "../../../../src/lib/accountRepository";
import { planStatus } from "../../../../src/lib/planStatus";
import { closePostgresDatabase, getPostgresDatabase } from "../../../../src/lib/postgres";
import { billingRecords, freeWeeks } from "../../../../src/lib/postgresSchema";
import { setStripeAdapter } from "../../../../src/lib/stripeApi";
import { saveStripeSubscription } from "../../../../src/lib/stripeMessages";
import { FakeStripe, StripeRefuses } from "../../../../tests/fakeStripe";

const KEY = "sk_test_verify_fake_stripe";

const PLAN_CHANGES = {
  "renewal-failed": (stripe: FakeStripe, id: string, at: Date) => stripe.failRenewal(id, at),
  unpaid: (stripe: FakeStripe, id: string) => stripe.stopRetrying(id),
  cancel: (stripe: FakeStripe, id: string) => stripe.cancelAtPeriodEnd(id),
  "cancelled-by-stripe": (stripe: FakeStripe, id: string, at: Date) => stripe.endPlan(id, at),
};

export async function withFakeStripe<Result>(statePath: string, work: (stripe: FakeStripe) => Promise<Result>) {
  process.env.STRIPE_SECRET_KEY = KEY;
  const stripe = new FakeStripe(KEY, existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : undefined);
  setStripeAdapter(stripe.adapter);
  try {
    const result = await work(stripe);
    writeFileSync(statePath, JSON.stringify(stripe.state(), null, 2) + "\n");
    return result;
  } finally {
    setStripeAdapter(null);
    await closePostgresDatabase();
  }
}

async function account(email: string) {
  const found = await findAccountByEmail(email);
  if (!found) throw new Error(`No Account exists for ${email}.`);
  return found;
}

async function save(email: string, subscriptionId: string) {
  const outcome = await saveStripeSubscription(subscriptionId);
  if (outcome.kind !== "saved") throw new Error(`The app did not save ${email}'s plan: ${"result" in outcome ? outcome.result : outcome.kind}.`);
}

export async function payForPlan(stripe: FakeStripe, email: string, now: Date) {
  const { id, role } = await account(email);
  const [record] = await getPostgresDatabase().select().from(billingRecords).where(eq(billingRecords.accountId, id));
  if (role === "admin" || record) throw new Error(`No plan started for ${email}: ${role === "admin" ? "it is an Admin" : "it already has a billing record"}.`);
  const subscription = stripe.finishWeeklyCheckout({ accountId: id, customer: `cus_verify_${id.replaceAll("-", "")}`, now });
  await save(email, subscription.id);
}

export async function changePlan(stripe: FakeStripe, email: string, change: keyof typeof PLAN_CHANGES, at: Date, now: Date) {
  const { id, role } = await account(email);
  const db = getPostgresDatabase();
  const [before] = await db.select().from(billingRecords).where(eq(billingRecords.accountId, id));
  if (!before) throw new Error(`${email} has no billing record. Run plan start first.`);
  try {
    PLAN_CHANGES[change](stripe, before.stripeSubscriptionId, at);
  } catch (error) {
    if (!(error instanceof StripeRefuses)) throw error;
    throw new Error(`Stripe sends ${change} only for ${error.message}. ${email}'s plan is ${before.stripeStatus}${before.cancelAtPeriodEnd ? ", cancelled" : ""}.`);
  }
  await save(email, before.stripeSubscriptionId);
  const [billingRecord] = await db.select().from(billingRecords).where(eq(billingRecords.accountId, id));
  const [freeWeek] = await db.select().from(freeWeeks).where(eq(freeWeeks.accountId, id));
  return { status: planStatus(role, freeWeek ?? null, billingRecord, now), billingRecord };
}
