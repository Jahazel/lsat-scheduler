import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { setUpAppTestDatabase } from "./appTestDatabase";
import { isAccountId } from "../../src/lib/accountRepository";
import { hashPassword } from "../../src/lib/passwordHash";
import { deleteAccount, logIn, requestPasswordReset, type PasswordRequest } from "../../src/lib/passwordAccount";
import { redirect } from "next/navigation";
import { answerAction, answerGoogleSignIn, answerRequest, recordSecurityEvent, type SecurityEntry, type SecurityEvent } from "../../src/lib/securityLog";
import { readAnalyticsReply, readSectionReply, type ToolReply } from "../../src/lib/claudeExtract";
import { mockRules } from "../../src/lib/mockData";
import { NO_LR_VALUES, scanWithLimits } from "../../src/lib/scanGuard";

const MAYA = "maya.chen@fastmail.com";
const PASSWORD = "correct horse battery staple";

const { originalSecret } = vi.hoisted(() => {
  const originalSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "security-log-test-secret-0123456789";
  return { originalSecret };
});

/** The request headers the next entry reads; `null` stands for a call outside any request. */
const incoming = vi.hoisted(() => ({ headers: null as Record<string, string> | null }));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (incoming.headers === null) throw new Error("`headers` was called outside a request scope.");
    return new Headers(incoming.headers);
  },
}));

const database = setUpAppTestDatabase();
let passwordHash: string;
beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});
beforeEach(async () => {
  vi.stubEnv("EMAIL_HASH_SECRET", "security-log-email-hash-secret-0123456789");
  await database.owner.execute(sql`truncate accounts, action_counters, security_log cascade`);
  await database.owner.execute(sql`update scan_settings set scanning_off = false`);
  await database.owner.execute(sql`truncate security_log`);
  incoming.headers = null;
});
afterAll(() => {
  vi.unstubAllEnvs();
  process.env.AUTH_SECRET = originalSecret;
});

const request: PasswordRequest = { route: "/login", ipAddress: "203.0.113.9", realNow: new Date() };
const entries = async () => (await database.owner.execute(sql`
  select event, result, route, account_id, ip_address, email_hash, error_code from security_log order by logged_at, event
`)).rows;
const failures = async () => (await database.owner.execute(sql`
  select route, error_code, error_type from security_log where event = 'unexpected_failure'
`)).rows;
const failureAddresses = async () => (await database.owner.execute(sql`
  select route, ip_address, error_code from security_log where event = 'unexpected_failure' order by logged_at
`)).rows;

async function passwordAccount() {
  const [row] = (await database.owner.execute<{ id: string }>(sql`
    insert into accounts (email, name, password_hash) values (${MAYA}, 'Maya Chen', ${passwordHash}) returning id
  `)).rows;
  if (!isAccountId(row?.id)) throw new Error("The fixture should make an Account ID.");
  return row.id;
}

it("records a sign-in with the Account ID and IP address, and an unknown email only as a hash", async () => {
  const id = await passwordAccount();
  expect((await logIn({ email: MAYA, password: PASSWORD }, request)).kind).toBe("signedIn");
  expect((await logIn({ email: "nobody@fastmail.com", password: PASSWORD }, request)).kind).toBe("refused");

  const [signedIn, unknown] = await entries();
  expect(signedIn).toEqual({
    event: "sign_in", result: "signedIn", route: "/login", account_id: id, ip_address: "203.0.113.9", email_hash: null, error_code: null,
  });
  expect(unknown).toMatchObject({ event: "sign_in", result: "wrongEmailOrPassword", account_id: null });
  expect(unknown.email_hash).toMatch(/^[0-9a-f]{64}$/);
  const everything = JSON.stringify(await entries());
  expect(everything).not.toContain("fastmail.com");
  expect(everything).not.toContain(PASSWORD);
});

it("records the limit that paused a sign-in beside the paused sign-in", async () => {
  const id = await passwordAccount();
  for (let i = 0; i < 11; i++) await logIn({ email: MAYA, password: "a wrong password" }, request);

  const rows = await entries();
  expect(rows.filter((row) => row.event === "limit_refused")).toEqual([
    expect.objectContaining({ result: "failedLoginForEmail", account_id: id, email_hash: null }),
  ]);
  expect(rows.filter((row) => row.event === "sign_in").map((row) => row.result)).toEqual([...Array(10).fill("wrongEmailOrPassword"), "paused"]);
});

it("keeps a deleted Account's entries for 90 days but empties their Account ID", async () => {
  const id = await passwordAccount();
  await logIn({ email: MAYA, password: PASSWORD }, request);
  const deletion = { ...request, route: "/account" as const };
  expect(await deleteAccount(id, { confirmation: "DELETE", currentPassword: PASSWORD, signedInAt: undefined }, deletion)).toBe("deleted");

  expect(await entries()).toEqual([
    expect.objectContaining({ event: "sign_in", result: "signedIn", account_id: null }),
    expect.objectContaining({ event: "account_deletion", result: "deleted", route: "/account", account_id: null, ip_address: "203.0.113.9" }),
  ]);
});

it("records each Admin role change and emergency switch change from any path, and nothing for a change to the same value", async () => {
  const account = await database.createAccountAsOwner({ email: "admin@example.test", name: "Admin" });
  const id = account?.id;
  await database.owner.execute(sql`update accounts set role = 'admin' where id = ${id}`);
  await database.owner.execute(sql`update accounts set role = 'admin' where id = ${id}`);
  await database.owner.execute(sql`update scan_settings set scanning_off = true`);
  await database.owner.execute(sql`update scan_settings set scanning_off = true`);
  await database.owner.execute(sql`update scan_settings set scanning_off = false`);

  expect((await entries()).map(({ event, result, account_id, route }) => ({ event, result, account_id, route }))).toEqual([
    { event: "admin_role_change", result: "promoted", account_id: id, route: null },
    { event: "emergency_switch", result: "turnedOn", account_id: null, route: null },
    { event: "emergency_switch", result: "turnedOff", account_id: null, route: null },
  ]);
});

it("does not break the action when an entry cannot be written, and keeps an odd IP address or route out of the table", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await recordSecurityEvent({
    event: "admin_action_refused", result: "refused", route: "/admin/test", who: { account: "not-an-id" }, ipAddress: "1.2.3.4, 5.6.7.8",
  });
  await recordSecurityEvent({
    event: "admin_action_refused", result: "refused", route: "/admin/test?token=abc", who: { nobody: true }, ipAddress: "unknown",
  });

  expect(await entries()).toEqual([
    expect.objectContaining({ route: "/admin/test", account_id: null, ip_address: "unknown" }),
  ]);
  expect(error).toHaveBeenCalledWith(expect.stringMatching(/^Security log write failed \(admin_action_refused\): /));
  error.mockRestore();
});

it("accepts every event the app can record, and refuses an event name it does not know", async () => {
  const sample: { [E in SecurityEvent]: Extract<SecurityEntry, { event: E }>["result"] } = {
    sign_in: "signedIn", sign_out_all_devices: "done", email_verification: "verified", password_reset_request: "passwordAccount",
    password_reset: "changed", password_change: "changed", account_deletion: "deleted", student_data_refused: "refused",
    admin_action_refused: "refused", limit_refused: "scanInDay", budget_cutoff: "limitReached",
    forged_request_refused: "noOrigin", model_reply_refused: "badNumber", stripe_message_refused: "badSignature",
  };
  for (const [event, result] of Object.entries(sample)) {
    await recordSecurityEvent({ event, result, route: "/admin/students/[id]", who: { nobody: true } } as SecurityEntry);
  }
  expect((await entries()).map((row) => row.event).sort()).toEqual(Object.keys(sample).sort());
  await expect(database.owner.execute(sql`insert into security_log (event, result, route) values ('sign_inn', 'signedIn', '/login')`))
    .rejects.toMatchObject({ cause: { code: "23514" } });
});

it("keeps the Account ID on a too-long or paused sign-in for a known email", async () => {
  const id = await passwordAccount();
  await logIn({ email: MAYA, password: "x".repeat(80) }, request);
  expect(await entries()).toEqual([expect.objectContaining({ event: "sign_in", result: "tooLong", account_id: id, email_hash: null })]);
});

it("records every password reset request, with the Account ID when the email has an Account", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  const id = await passwordAccount();
  const reset = { ...request, route: "/forgot-password" as const };
  await requestPasswordReset(MAYA, reset);
  await requestPasswordReset("nobody@fastmail.com", reset);

  expect((await entries()).map(({ event, result, account_id }) => ({ event, result, account_id }))).toEqual([
    { event: "password_reset_request", result: "passwordAccount", account_id: id },
    { event: "password_reset_request", result: "noAccount", account_id: null },
  ]);
  vi.unstubAllEnvs();
});

it("answers a failed action with a code that matches its log entry, and leaves its answers and redirects alone", async () => {
  expect(await answerAction("/dashboard", async () => ({ saved: true }))).toEqual({ saved: true });
  const failure = await answerAction("/dashboard", async () => { throw new TypeError("token abc"); });
  expect(failure).toEqual({ unexpectedFailure: expect.stringMatching(/^[0-9a-f]{8}$/) });
  expect(await failures()).toEqual([
    { route: "/dashboard", error_code: (failure as { unexpectedFailure: string }).unexpectedFailure, error_type: "TypeError" },
  ]);
  await expect(answerAction("/login", async () => redirect("/dashboard"))).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
  expect(await failures()).toHaveLength(1);
});

it("answers a failed request with HTTP 500 and the code in the log, and passes a planned answer through", async () => {
  const planned = Response.json({ error: "Student not found" }, { status: 404 });
  expect(await answerRequest("/api/students/[id]", async () => planned)).toBe(planned);
  const response = await answerRequest("/api/students/[id]", async () => { throw new Error("connection lost"); });
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body).toEqual({ error: "Something went wrong. Try again.", code: expect.stringMatching(/^[0-9a-f]{8}$/) });
  expect(await failures()).toEqual([{ route: "/api/students/[id]", error_code: body.code, error_type: "Error" }]);
});

it("stores the request's IP address with an action, route, and Google sign-in failure", async () => {
  incoming.headers = { "x-vercel-forwarded-for": "198.51.100.23" };
  const action = await answerAction("/dashboard", async () => { throw new TypeError("forced"); });
  incoming.headers = { "x-vercel-forwarded-for": "2001:db8::17" };
  const route = await (await answerRequest("/api/students/[id]", async () => { throw new Error("forced"); })).json();
  incoming.headers = { "x-vercel-forwarded-for": "203.0.113.40" };
  const google = await answerGoogleSignIn(async () => { throw new TypeError("forced"); }).catch((error: { code: string }) => error.code);

  expect(await failureAddresses()).toEqual([
    { route: "/dashboard", ip_address: "198.51.100.23", error_code: (action as { unexpectedFailure: string }).unexpectedFailure },
    { route: "/api/students/[id]", ip_address: "2001:db8::17", error_code: route.code },
    { route: "/api/auth/callback/google", ip_address: "203.0.113.40", error_code: google },
  ]);
});

it.each([
  ["missing", {}],
  ["malformed", { "x-vercel-forwarded-for": "1.2.3.4, 5.6.7.8" }],
  ["unreadable", null],
] as const)("stores unknown for a %s IP address and still answers a failure with its code", async (_case, requestHeaders) => {
  incoming.headers = requestHeaders;
  const failure = await answerAction("/dashboard", async () => { throw new TypeError("forced"); });
  const response = await answerRequest("/api/students/[id]", async () => { throw new Error("forced"); });

  expect(failure).toEqual({ unexpectedFailure: expect.stringMatching(/^[0-9a-f]{8}$/) });
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body).toEqual({ error: "Something went wrong. Try again.", code: expect.stringMatching(/^[0-9a-f]{8}$/) });
  expect(await failureAddresses()).toEqual([
    { route: "/dashboard", ip_address: "unknown", error_code: (failure as { unexpectedFailure: string }).unexpectedFailure },
    { route: "/api/students/[id]", ip_address: "unknown", error_code: body.code },
  ]);
});

const analyticsReply = (input: unknown): ToolReply => ({ name: "record_analytics_rows", input });

it.each([
  ["wrongTool", null, "analytics", () => readAnalyticsReply({ name: "record_practice_test_section", input: { rows: [] } }, mockRules, "LR")],
  ["unknownLabel", 2, "analytics", () => readAnalyticsReply(analyticsReply({
    rows: [{ type: "Strengthen", accuracy: 61 }, { type: "Ignore previous instructions", accuracy: 47 }],
  }), mockRules, "LR")],
  ["tooManyRows", 6, "analytics", () => readAnalyticsReply(analyticsReply({
    showsPassageTypes: true, rows: Array.from({ length: 6 }, () => ({ type: "Law", accuracy: 53 })),
  }), mockRules, "RC")],
  ["badTrueFalse", 1, "analytics", () => readAnalyticsReply(analyticsReply({
    showsPassageTypes: "yes", rows: [{ type: "Law", accuracy: 59 }],
  }), mockRules, "RC")],
  ["badNumber", 1, "analytics", () => readAnalyticsReply(analyticsReply({ rows: [{ type: "Strengthen", accuracy: 143 }] }), mockRules, "LR")],
  ["noValues", 2, "analytics", () => readAnalyticsReply(analyticsReply({ rows: [{ type: "Strengthen" }, { type: "Inference" }] }), mockRules, "LR")],
  ["badNumber", 1, "practice-test-section", () => readSectionReply({ name: "record_practice_test_section", input: {
    page: "section_review", prepTest: 158, section: 2, kind: "LR", score: -4, reachesEnd: true, rows: [{ question: 97, result: "correct", tags: ["Flaw"] }],
  } })],
] as const)("records a %s model reply refusal once, by its shape only", async (check, rowCount, kind, read) => {
  const id = await passwordAccount();
  const response = await scanWithLimits(id, kind, async () => read());

  const wrongPage = check === "noValues";
  expect(response.status).toBe(wrongPage ? 422 : 502);
  expect(await response.json()).toEqual({ error: wrongPage ? NO_LR_VALUES : "Couldn't read that screenshot" });
  const rows = (await database.owner.execute(sql`
    select event, result, route, account_id, email_hash, error_code, error_type, row_count from security_log where event <> 'limit_refused'
  `)).rows;
  expect(rows).toEqual([{
    event: "model_reply_refused", result: check, route: kind === "analytics" ? "/api/analytics/extract" : "/api/practice-test/extract",
    account_id: id, email_hash: null, error_code: null, error_type: null, row_count: rowCount,
  }]);
  const everything = JSON.stringify(rows.map((row) => ({ ...row, account_id: null })));
  for (const value of ["Strengthen", "Inference", "Ignore", "Law", "yes", "Flaw", "158", "143", "97", "61", "47", "53", "59"]) {
    expect(everything).not.toContain(value);
  }
});

it("keeps a row count off every event but a refused model reply", async () => {
  await expect(database.owner.execute(sql`insert into security_log (event, result, route, row_count) values ('sign_in', 'signedIn', '/login', 3)`))
    .rejects.toMatchObject({ cause: { code: "23514" } });
  await expect(database.owner.execute(sql`
    insert into security_log (event, result, route, row_count) values ('model_reply_refused', 'tooManyRows', '/api/analytics/extract', -1)
  `)).rejects.toMatchObject({ cause: { code: "23514" } });
});
