import type { StripeAdapter, StripeCall } from "../src/lib/stripeApi";
import { saveStripeSubscription, type StripeSubscription } from "../src/lib/stripeMessages";

type Customer = { id: string; email: string; metadata: Record<string, string> };
type CheckoutSession = { id: string; customer: string; status: "open" | "expired" | "complete"; form: Record<string, string> };
type Invoice = { id: string; customer: string; subscription: string; status: "open" | "paid" | "void"; amount_paid: number };
type Answer = { status: number; body: unknown };

export type FakeStripeState = { customers: Customer[]; sessions: CheckoutSession[]; subscriptions: StripeSubscription[]; invoices: Invoice[] };

const DAY = 86_400;
export const FREE_WEEK_END = 1_794_000_000;
export const unixSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

export const period = (end: number, interval = "week", start = end - 7 * DAY): StripeSubscription["items"] => ({
  data: [{ current_period_start: start, current_period_end: end, price: { recurring: { interval, interval_count: 1 } } }],
});

export function freeWeekSubscription(id: string, accountId: string, changes: Partial<StripeSubscription> = {}): StripeSubscription {
  return {
    id, customer: `cus_${id.slice(4)}`, status: "trialing", created: 1_793_400_000, metadata: { account_id: accountId },
    trial_start: FREE_WEEK_END - 7 * DAY, trial_end: FREE_WEEK_END, ended_at: null, cancel_at: null, cancel_at_period_end: false,
    cancellation_details: { reason: null }, items: period(FREE_WEEK_END),
    latest_invoice: { created: 1_793_400_000, status_transitions: { finalized_at: 1_793_400_000 } },
    ...changes,
  };
}

/** Puts the subscription and its paid invoices in Stripe, then saves it with the webhook's own save. Its requests stay out of `requests`. */
export async function savePlan(stripe: FakeStripe, subscription: StripeSubscription, paidAmountsInCents: number[] = []) {
  const logged = stripe.requests.length;
  stripe.putSubscription(subscription);
  stripe.setPaidInvoices(subscription.id, paidAmountsInCents);
  const outcome = await saveStripeSubscription(subscription.id);
  stripe.requests.length = logged;
  if (outcome.kind !== "saved") throw new Error(`The app did not save ${subscription.id}: ${"result" in outcome ? outcome.result : outcome.kind}.`);
}

const failure = (status: number): Answer => ({ status, body: { error: { type: status === 500 ? "api_error" : "invalid_request_error" } } });
const ok = (body: unknown): Answer => ({ status: 200, body: structuredClone(body) });

export class StripeRefuses extends Error {
  override name = "StripeRefuses";
}

/**
 * An in-memory Stripe for the tests and the verify tool. Install `adapter` with `setStripeAdapter`, and the app's own
 * Stripe requests read and change what it holds.
 */
export class FakeStripe implements FakeStripeState {
  customers: Customer[] = [];
  sessions: CheckoutSession[] = [];
  subscriptions: StripeSubscription[] = [];
  invoices: Invoice[] = [];
  portalSessionForms: Record<string, string>[] = [];
  /** Each request as `<method> /v1/<path>`, in the order the app sent them. */
  requests: string[] = [];
  down = false;
  pageSize = 100;
  latencyMs = 0;
  /** Wraps each request that passed the key check: run something before or after `answer`, or answer otherwise. */
  intercept: ((call: StripeCall, answer: () => Promise<Answer>) => Promise<Answer>) | null = null;

  constructor(public secretKey: string, state?: FakeStripeState) {
    if (state) Object.assign(this, structuredClone(state));
  }

  state(): FakeStripeState {
    const { customers, sessions, subscriptions, invoices } = this;
    return structuredClone({ customers, sessions, subscriptions, invoices });
  }

  readonly adapter: StripeAdapter = async (call) => {
    this.requests.push(`${call.method} /v1/${call.path}`);
    if (call.secretKey !== this.secretKey) return failure(401);
    if (this.down) return failure(500);
    if (this.latencyMs) await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
    const answer = async () => this.answer(call);
    return this.intercept ? this.intercept(call, answer) : answer();
  };

  subscription(id: string) {
    const found = this.subscriptions.find((subscription) => subscription.id === id);
    if (!found) throw new Error(`Stripe holds no subscription ${id}.`);
    return found;
  }

  putSubscription(subscription: StripeSubscription) {
    this.subscriptions = [...this.subscriptions.filter(({ id }) => id !== subscription.id), subscription];
    return subscription;
  }

  setPaidInvoices(subscriptionId: string, amountsInCents: number[]) {
    const customer = this.subscriptions.find(({ id }) => id === subscriptionId)?.customer ?? `cus_${subscriptionId.slice(4)}`;
    this.invoices = this.invoices.filter((invoice) => !(invoice.subscription === subscriptionId && invoice.status === "paid"));
    for (const amount of amountsInCents) this.addInvoice({ id: subscriptionId, customer }, "paid", amount);
  }

  addInvoice(subscription: Pick<StripeSubscription, "id" | "customer">, status: Invoice["status"], amountPaid = 0) {
    const invoice = { id: `in_fake${this.invoices.length + 1}`, customer: subscription.customer, subscription: subscription.id, status, amount_paid: amountPaid };
    this.invoices.push(invoice);
  }

  /**
   * What Stripe holds once a Weekly Checkout finishes: a free week that ends at `trialEnd`, or with none, a first
   * week charged at once.
   */
  finishWeeklyCheckout({ accountId, customer, trialEnd, now }: { accountId: string; customer: string; trialEnd: Date | null; now: Date }) {
    const start = unixSeconds(now);
    const end = trialEnd ? unixSeconds(trialEnd) : start + 7 * DAY;
    const id = `sub_fake${this.subscriptions.length + 1}`;
    const subscription = this.putSubscription(freeWeekSubscription(id, accountId, {
      customer, status: trialEnd ? "trialing" : "active", created: start,
      trial_start: trialEnd ? start : null, trial_end: trialEnd ? end : null, items: period(end, "week", start),
      latest_invoice: { created: start, status_transitions: { finalized_at: start } },
    }));
    this.setPaidInvoices(id, [trialEnd ? 0 : 2999]);
    return subscription;
  }

  failRenewal(id: string, at: Date) {
    const subscription = this.subscription(id);
    if (subscription.status !== "active" || !this.charged(id) || subscription.cancel_at_period_end) {
      throw new StripeRefuses("a paid plan that renews, such as a newly seeded student's");
    }
    const failedAt = unixSeconds(at);
    const interval = subscription.items.data[0].price.recurring?.interval ?? "week";
    subscription.status = "past_due";
    subscription.items = period(unixSeconds(nextRenewal(at, interval)), interval, failedAt);
    subscription.latest_invoice = { created: failedAt, status_transitions: { finalized_at: failedAt } };
    this.addInvoice(subscription, "open");
  }

  stopRetrying(id: string) {
    const subscription = this.subscription(id);
    if (subscription.status !== "past_due" || !this.charged(id)) throw new StripeRefuses("a retrying plan: run renewal-failed first");
    subscription.status = "unpaid";
  }

  cancelAtPeriodEnd(id: string) {
    const subscription = this.subscription(id);
    if (!["trialing", "active", "past_due"].includes(subscription.status) || subscription.cancel_at_period_end) {
      throw new StripeRefuses("a free week, paid, or retrying plan that is not cancelled yet");
    }
    subscription.cancel_at_period_end = true;
    subscription.cancellation_details = { reason: "cancellation_requested" };
  }

  endPlan(id: string, at: Date) {
    const subscription = this.subscription(id);
    const failedAt = subscription.status === "past_due" ? subscription.latest_invoice?.created : undefined;
    const endedAt = unixSeconds(at);
    if (subscription.status === "canceled" || !(subscription.cancel_at_period_end || subscription.status === "past_due")
      || (failedAt !== undefined && endedAt < failedAt)) {
      throw new StripeRefuses("a cancelled or retrying plan, at or after its failed renewal: run cancel or renewal-failed first");
    }
    subscription.status = "canceled";
    subscription.ended_at = endedAt;
    if (subscription.trial_end !== null) subscription.trial_end = Math.min(subscription.trial_end, endedAt);
    subscription.cancellation_details = { reason: subscription.cancel_at_period_end ? "cancellation_requested" : "payment_failed" };
  }

  finishOpenCheckoutsUnpaid() {
    for (const session of this.sessions.filter(({ status }) => status === "open")) {
      session.status = "complete";
      const subscription = this.putSubscription(freeWeekSubscription(`sub_paid${this.subscriptions.length + 1}`, session.form["subscription_data[metadata][account_id]"] ?? "", {
        customer: session.customer, status: "incomplete", trial_start: null, trial_end: null,
      }));
      this.addInvoice(subscription, "open");
    }
  }

  private charged(id: string) {
    return this.invoices.some((invoice) => invoice.subscription === id && invoice.status === "paid" && invoice.amount_paid > 0);
  }

  private answer({ method, path, form = {} }: StripeCall): Answer {
    const url = new URL(path, "https://api.stripe.com/v1/");
    const query = url.searchParams;
    const parts = url.pathname.slice("/v1/".length).split("/");
    const id = parts.find((part) => /^(?:cus|sub|in|cs)_\w+$/.test(part));
    switch (`${method} ${parts.map((part) => (part === id ? ":id" : part)).join("/")}`) {
      case "GET customers":
        return ok({ data: this.customers.filter((customer) => customer.email === query.get("email")) });
      case "POST customers": {
        const customer = { id: `cus_test${this.customers.length + 1}`, email: form.email ?? "", metadata: { account_id: form["metadata[account_id]"] ?? "" } };
        this.customers.push(customer);
        return ok(customer);
      }
      case "GET subscriptions": {
        // Without status=all, Stripe lists every subscription but cancelled ones.
        const listed = this.subscriptions
          .filter((subscription) => (query.get("status") === "all" || subscription.status !== "canceled")
            && (!query.has("customer") || subscription.customer === query.get("customer")))
          .toSorted((a, b) => b.created - a.created || b.id.localeCompare(a.id));
        const after = query.get("starting_after");
        const start = after ? listed.findIndex((subscription) => subscription.id === after) + 1 : 0;
        return ok({ object: "list", data: listed.slice(start, start + this.pageSize), has_more: start + this.pageSize < listed.length });
      }
      case "GET subscriptions/:id": {
        const subscription = this.subscriptions.find((found) => found.id === id);
        return subscription ? ok(subscription) : failure(404);
      }
      case "DELETE subscriptions/:id": {
        const subscription = this.subscriptions.find((found) => found.id === id);
        if (!subscription) return failure(404);
        if (["canceled", "incomplete_expired"].includes(subscription.status)) return failure(400);
        subscription.status = "canceled";
        return ok(subscription);
      }
      case "GET invoices":
        return ok({ data: this.invoices.filter((invoice) => invoice.status === query.get("status")
          && (!query.has("customer") || invoice.customer === query.get("customer"))
          && (!query.has("subscription") || invoice.subscription === query.get("subscription"))) });
      case "POST invoices/:id/void": {
        const invoice = this.invoices.find((found) => found.id === id && found.status === "open");
        if (!invoice) return failure(400);
        invoice.status = "void";
        return ok(invoice);
      }
      case "GET checkout/sessions":
        return ok({ data: this.sessions.filter((session) => session.customer === query.get("customer") && session.status === query.get("status"))
          .map((session) => ({ id: session.id })) });
      case "POST checkout/sessions": {
        const session: CheckoutSession = { id: `cs_test${this.sessions.length + 1}`, customer: form.customer ?? "", status: "open", form };
        this.sessions.push(session);
        return ok({ id: session.id, url: `https://checkout.stripe.com/c/pay/${session.id}` });
      }
      case "GET checkout/sessions/:id": {
        const session = this.sessions.find((found) => found.id === id);
        return session ? ok({ id: session.id, status: session.status }) : failure(404);
      }
      case "POST checkout/sessions/:id/expire": {
        const session = this.sessions.find((found) => found.id === id && found.status === "open");
        if (!session) return failure(400);
        session.status = "expired";
        return ok({ id: session.id, status: session.status });
      }
      case "POST billing_portal/sessions":
        this.portalSessionForms.push(form);
        return ok({ id: "bps_test_1", object: "billing_portal.session", url: `https://billing.stripe.com/p/session/test_${form.customer}` });
      default:
        return failure(404);
    }
  }
}

function nextRenewal(from: Date, interval: string) {
  const end = new Date(from);
  if (interval === "week") end.setUTCDate(end.getUTCDate() + 7); else end.setUTCMonth(end.getUTCMonth() + 1);
  return end;
}
