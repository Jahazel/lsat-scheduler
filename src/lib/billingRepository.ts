import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { isAccountId } from "./accountRepository";
import { configuredSiteUrl } from "./email";
import { planStatus, type PlanStatus } from "./planStatus";
import { getPostgresDatabase, type PostgresTransaction } from "./postgres";
import { accounts, billingRecords, freeWeeks } from "./postgresSchema";
import { stripeRequest, stripeSecretKey } from "./stripeApi";
import { stripeCannotCancel } from "./stripeStatus";

type Database = ReturnType<typeof getPostgresDatabase> | PostgresTransaction;

function selectAccountPlans(db: Database = getPostgresDatabase()) {
  return db
    .select({
      accountId: accounts.id,
      role: accounts.role,
      email: accounts.email,
      customerId: billingRecords.stripeCustomerId,
      subscriptionId: billingRecords.stripeSubscriptionId,
      plan: billingRecords.plan,
      stripeStatus: billingRecords.stripeStatus,
      paidPeriodEndsAt: billingRecords.paidPeriodEndsAt,
      renewalFailedAt: billingRecords.renewalFailedAt,
      cancelAtPeriodEnd: billingRecords.cancelAtPeriodEnd,
      cancellationReason: billingRecords.cancellationReason,
      freeWeekEnds: freeWeeks.endsAt,
    })
    .from(accounts)
    .leftJoin(billingRecords, eq(billingRecords.accountId, accounts.id))
    .leftJoin(freeWeeks, eq(freeWeeks.accountId, accounts.id));
}

type AccountPlanRow = Awaited<ReturnType<typeof selectAccountPlans>>[number];

function accountPlan(row: AccountPlanRow, realNow: Date): PlanStatus {
  const { plan, stripeStatus, cancelAtPeriodEnd } = row;
  const record = plan && stripeStatus && cancelAtPeriodEnd !== null
    ? {
      plan, stripeStatus, cancelAtPeriodEnd,
      paidPeriodEndsAt: row.paidPeriodEndsAt, renewalFailedAt: row.renewalFailedAt,
      cancellationReason: row.cancellationReason,
    }
    : null;
  const freeWeek = row.freeWeekEnds ? { endsAt: row.freeWeekEnds } : null;
  return planStatus(row.role, freeWeek, record, realNow);
}

export type AccountPlanState = { status: PlanStatus; email: string; customerId: string | null; subscriptionId: string | null };

export async function loadAccountPlanState(accountId: string, realNow: Date, db?: Database): Promise<AccountPlanState | null> {
  if (!isAccountId(accountId)) return null;
  const [row] = await selectAccountPlans(db).where(eq(accounts.id, accountId));
  if (!row) return null;
  return { status: accountPlan(row, realNow), email: row.email, customerId: row.customerId, subscriptionId: row.subscriptionId };
}

export async function loadAccountPlan(accountId: string, realNow: Date): Promise<PlanStatus> {
  return (await loadAccountPlanState(accountId, realNow))?.status ?? { kind: "no_plan" };
}

export async function loadAccountPlans(accountIds: string[], realNow: Date): Promise<Map<string, PlanStatus>> {
  const ids = accountIds.filter(isAccountId);
  if (ids.length === 0) return new Map();
  const rows = await selectAccountPlans().where(inArray(accounts.id, ids));
  return new Map(rows.map((row) => [row.accountId, accountPlan(row, realNow)]));
}

const PORTAL_RETURN_PATHS = { account: "/account", this_week: "/dashboard" } as const;

export type PortalReturn = keyof typeof PORTAL_RETURN_PATHS;

const portalSessionSchema = z.object({ url: z.string().startsWith("https://billing.stripe.com/") });

/** Opens a Stripe Customer Portal session for a student's own plan, returning to the page that opened it. An admin or an Account with no plan gets none. */
export async function openCustomerPortalSession(accountId: string, from: PortalReturn): Promise<string | null> {
  if (!isAccountId(accountId)) return null;
  const [row] = await getPostgresDatabase()
    .select({ customer: billingRecords.stripeCustomerId })
    .from(billingRecords)
    .innerJoin(accounts, eq(accounts.id, billingRecords.accountId))
    .where(and(eq(billingRecords.accountId, accountId), ne(accounts.role, "admin")));
  if (!row) return null;
  const site = configuredSiteUrl();
  if (!site) throw new Error("SITE_URL is not set, so this place cannot send students back from Stripe.");
  const portal = await stripeRequest("billing_portal/sessions", stripeSecretKey(), {
    customer: row.customer,
    return_url: new URL(PORTAL_RETURN_PATHS[from], site).toString(),
  });
  return portalSessionSchema.parse(portal).url;
}

const openSubscriptionsSchema = z.object({
  data: z.array(z.object({ id: z.string().regex(/^sub_\w+$/), status: z.string() })),
});

export async function endPlanNow(accountId: string, db: PostgresTransaction) {
  const [row] = await db.select({ customer: billingRecords.stripeCustomerId })
    .from(billingRecords)
    .where(eq(billingRecords.accountId, accountId));
  if (!row) return;
  const secretKey = stripeSecretKey();
  // Stripe lists every subscription except cancelled ones; an expired incomplete one cannot be cancelled.
  const open = openSubscriptionsSchema.parse(
    await stripeRequest(`subscriptions?customer=${encodeURIComponent(row.customer)}&limit=100`, secretKey),
  );
  for (const subscription of open.data) {
    if (stripeCannotCancel(subscription.status)) continue;
    await stripeRequest(`subscriptions/${subscription.id}`, secretKey, undefined, "DELETE");
  }
}
