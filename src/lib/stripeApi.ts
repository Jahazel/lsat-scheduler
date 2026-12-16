const STRIPE_API_VERSION = "2025-03-31.basil";

class StripeRequestFailed extends Error {
  override name = "StripeRequestFailed";
}

export class StripeKeyProblem extends Error {
  override name = "StripeKeyProblem";
  constructor(readonly problem: "missing" | "refused") {
    super(problem === "missing" ? "STRIPE_SECRET_KEY is not set." : "Stripe refused STRIPE_SECRET_KEY.");
  }
}

export function stripeSecretKey() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) throw new StripeKeyProblem("missing");
  return secretKey;
}

export type StripeCall = {
  method: "GET" | "POST" | "DELETE";
  /** The path below `/v1/`, with its query string. */
  path: string;
  secretKey: string;
  form?: Record<string, string>;
};

/** One way to reach Stripe: the HTTP API, or the in-memory fake Stripe that the tests and the verify tool use. */
export type StripeAdapter = (call: StripeCall) => Promise<{ status: number; body: unknown }>;

const httpStripe: StripeAdapter = async ({ method, path, secretKey, form }) => {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${secretKey}`, "stripe-version": STRIPE_API_VERSION },
    body: form ? new URLSearchParams(form) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, body: response.ok ? await response.json() : null };
};

let adapter = httpStripe;

/** Sends every later Stripe request to `fake`, or back to the HTTP API when `fake` is null. */
export function setStripeAdapter(fake: StripeAdapter | null) {
  adapter = fake ?? httpStripe;
}

export async function stripeRequest(
  path: string,
  secretKey: string,
  form?: Record<string, string>,
  method: StripeCall["method"] = form ? "POST" : "GET",
): Promise<unknown> {
  const { status, body } = await adapter({ method, path, secretKey, form });
  if (status === 401 || status === 403) throw new StripeKeyProblem("refused");
  if (status < 200 || status > 299) throw new StripeRequestFailed(`Stripe answered ${status}`);
  return body;
}
