#!/usr/bin/env node
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { resolve, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { tsImport } from "tsx/esm/api";
import { serverErrors } from "./appLog.mjs";

const planChanges = ["start", "end", "renewal-failed", "unpaid", "cancel", "cancelled-by-stripe"];
const backdatedPlanChanges = ["renewal-failed", "cancelled-by-stripe"];
const commands = {
  launch: {
    args: " [--production]", valid: (extra) => extra.length === 0 || extra.length === 1 && extra[0] === "--production",
    does: "Start DrillMap on http://127.0.0.1:3100 with a new disposable Postgres database. Keep this terminal open; Ctrl+C stops the run. --production builds the app and runs the build instead of next dev.",
    example: "launch \"$VERIFY_RUN_DIR\"",
  },
  doctor: {
    args: "", valid: (extra) => extra.length === 0,
    does: "Check that this run's app, port, Git revision, and database are healthy. Read-only. Prints JSON.",
    example: "doctor \"$VERIFY_RUN_DIR\" > \"$VERIFY_RUN_DIR/doctor.json\"",
  },
  seed: {
    args: " student|admin <email> [--not-onboarded]",
    valid: (extra) => ["student", "admin"].includes(extra[0]) && (extra.length === 2 || extra.length === 3 && extra[2] === "--not-onboarded"),
    does: "Create a fixture Account, onboarded with the feature map's baseline answers unless --not-onboarded.",
    example: "seed \"$VERIFY_RUN_DIR\" student amy@example.test",
  },
  session: {
    args: " <email> [--signed-in-minutes-ago <minutes>]",
    valid: (extra) => extra.length === 1 || extra.length === 3 && extra[1] === "--signed-in-minutes-ago" && /^\d+$/.test(extra[2]),
    does: "Print a one-hour session cookie (name, value, url) that signs the browser in as an existing Account.",
    example: "session \"$VERIFY_RUN_DIR\" verify-admin@example.test",
  },
  plan: {
    args: ` <email> ${planChanges.join("|")} [--days-ago <n>]`,
    valid: (extra) => planChanges.includes(extra[1])
      && (extra.length === 2 || extra.length === 4 && backdatedPlanChanges.includes(extra[1]) && extra[2] === "--days-ago" && /^\d+$/.test(extra[3])),
    does: "Stand in for Stripe, which never runs locally. start writes what Stripe's webhook writes after Checkout: the free-week Weekly plan and the used free week, or a paid Weekly plan with no free week when the email already used one, since Checkout then charges at once. Its JSON plan is 'free week' or 'paid'. end removes the billing record, as if Stripe ended the plan, so Account deletion can finish. The other changes rewrite an existing billing record with the webhook's own mapping, as if Stripe sent that event, and print the plan status the app now shows. renewal-failed: a paid plan's renewal failed, and Stripe retries for 7 days. unpaid: Stripe stopped retrying a retrying plan. cancel: the student cancels, and the plan ends at the paid period's or free week's end. cancelled-by-stripe: Stripe ended the plan, after a cancel or after failed payments. Each change refuses a plan Stripe could not send it for. --days-ago <n> backdates renewal-failed's failure or cancelled-by-stripe's end by n days, since students run on the real clock. Prints JSON.",
    example: "plan \"$VERIFY_RUN_DIR\" verify-student@example.test renewal-failed --days-ago 6",
  },
  inspect: {
    args: "", valid: (extra) => extra.length === 0,
    does: "Run doctor, then print this run's stored records as JSON. Never reads password hashes.",
    example: "inspect \"$VERIFY_RUN_DIR\" > \"$VERIFY_RUN_DIR/records-after.json\"",
  },
  "reset-signup-limit": {
    args: "", valid: (extra) => extra.length === 0,
    does: "Clear this run's per-IP signup count, so more password signups send their verification emails. Every local signup comes from one IP address. Prints JSON.",
    example: "reset-signup-limit \"$VERIFY_RUN_DIR\"",
  },
  logs: {
    args: " [--from <byte>]", valid: (extra) => extra.length === 0 || extra.length === 2 && extra[0] === "--from" && /^\d+$/.test(extra[1]),
    does: "Print server errors from app.log. Pass the last output's \"to\" as --from to see only newer errors.",
    example: "logs \"$VERIFY_RUN_DIR\" --from 18342",
  },
  restart: {
    args: "", valid: (extra) => extra.length === 0,
    does: "Relaunch a run on the current commit after Doctor reports that HEAD changed. Keeps the run directory, its database with the seeded fixture Accounts, its scratch folder, and --production if launch used it. Applies new migrations. Keep this terminal open, as with launch.",
    example: "restart \"$VERIFY_RUN_DIR\"",
  },
  cleanup: {
    args: "", valid: (extra) => extra.length === 0,
    does: "Stop this run's app and drop its database. Evidence stays in the run directory.",
    example: "cleanup \"$VERIFY_RUN_DIR\"",
  },
};
const usage = (name) => `local.mjs ${name} <run-dir>${commands[name].args}`;
const help = (name) => `Usage: ${usage(name)}\n\n${commands[name].does}\n\nExample:\n  ./.agents/skills/verify/scripts/local.mjs ${commands[name].example}\n`;
const overview = () => `Usage: local.mjs <command> <run-dir> [arguments]\n       local.mjs <command> --help\n\n`
  + `<run-dir> is below .verification/evidence/. launch needs a new one, such as .verification/evidence/20261025T120000Z;\nrestart and the other commands take the directory that launch made.\n`
  + `Run from the repository root. Every command needs DATABASE_URL set to a loopback Postgres owner connection.\n\nCommands:\n`
  + Object.entries(commands).map(([name, { does }]) => `  ${name.padEnd(Math.max(...Object.keys(commands).map((key) => key.length)))} ${does.split(". ")[0].replace(/\.$/, "")}.`).join("\n")
  + `\n\nThe full recipe is .agents/skills/verify/SKILL.md.\n`;
function refuse(message) {
  console.error(message);
  process.exit(1);
}

const [command, directory, ...extra] = process.argv.slice(2);
if (!command) refuse(overview());
if (command === "help" && Object.hasOwn(commands, directory)) {
  process.stdout.write(help(directory));
  process.exit(0);
}
if (["--help", "-h", "help"].includes(command)) {
  process.stdout.write(overview());
  process.exit(0);
}
if (!Object.hasOwn(commands, command)) refuse(`Unknown command "${command}".\n\n${overview()}`);
if ([directory, ...extra].some((arg) => arg === "--help" || arg === "-h")) {
  process.stdout.write(help(command));
  process.exit(0);
}
if (!directory || !commands[command].valid(extra)) refuse(`Usage: ${usage(command)}\nSee local.mjs ${command} --help for an example.`);

const { createPostgresTestDatabase } = await tsImport("../../../../tests/postgres/testDatabase.ts", import.meta.url);
const { closePostgresDatabase, createPostgresConnection, postgresSettingForDatabase, requirePostgresTestTarget } = await tsImport("../../../../src/lib/postgres.ts", import.meta.url);
const { applyPostgresMigrations } = await tsImport("../../../../src/lib/postgresMigrations.ts", import.meta.url);
const { sql } = await import("drizzle-orm");
requirePostgresTestTarget();

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const base = resolve(root, ".verification/evidence");
const run = resolve(root, directory);
if (!relative(base, run) || relative(base, run).startsWith("..")) {
  throw new Error("The run directory must be below .verification/evidence/.");
}
const url = "http://127.0.0.1:3100";
const statePath = resolve(run, "instance.json");
const revision = () => execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const save = (name, value) => writeFileSync(resolve(run, name), JSON.stringify(value, null, 2) + "\n");
const stateSchema = z.object({
  root: z.literal(root), run: z.literal(run), url: z.literal(url),
  supervisorPid: z.number().int().positive(), production: z.boolean().default(false),
  appPid: z.number().int().positive(), revision: z.string(), status: z.enum(["starting", "ready", "restarting", "stopped"]),
  postgresDatabase: z.string().regex(/^drillmap_test_[a-f0-9]+$/),
});
const loadState = () => stateSchema.parse(JSON.parse(readFileSync(statePath, "utf8")));
function assertSupervisor(state) {
  const args = execFileSync("ps", ["-p", String(state.supervisorPid), "-o", "command="], { encoding: "utf8" });
  if (!args.includes("skills/verify/scripts/local.mjs") || !/ (?:launch|restart) /.test(args) || !args.includes(relative(root, run))) {
    throw new Error("The recorded process is not this run's verification supervisor.");
  }
}
async function freePort(port) {
  const server = createServer();
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", done);
  });
  await new Promise((done) => server.close(done));
}
async function postgres(work) {
  const connection = createPostgresConnection({ database: loadState().postgresDatabase });
  try { return await work(connection.db); } finally { await connection.close(); }
}
function listener(port) {
  if (process.platform === "linux") {
    // Linux lsof skips Next's server: its process name "next-server (v1" has an unclosed bracket.
    const pids = [...execFileSync("ss", ["-ltnpH", `sport = :${port}`], { encoding: "utf8" }).matchAll(/pid=(\d+)/g)].map((match) => Number(match[1]));
    if (pids.length === 0) throw new Error(`Nothing listens on port ${port}.`);
    return pids;
  }
  return execFileSync("lsof", ["-t", "-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" })
    .trim().split(/\s+/).map(Number);
}
function belongsTo(pid, ancestor) {
  for (let count = 0; count < 12 && pid > 1; count++) {
    if (pid === ancestor) return true;
    pid = Number(execFileSync("ps", ["-p", String(pid), "-o", "ppid="], { encoding: "utf8" }).trim());
  }
  return false;
}
async function doctor() {
  const state = loadState();
  const restartCommand = `./.agents/skills/verify/scripts/local.mjs restart ${relative(root, run)}`;
  if (state.status === "stopped") throw new Error("This run is stopped and its database dropped. Launch a new run.");
  if (state.status !== "ready") throw new Error(`Instance is not ready (status: ${state.status}). Wait for the Ready line, or run ${restartCommand}.`);
  assertSupervisor(state);
  if (state.revision !== revision()) {
    throw new Error(`HEAD changed from ${state.revision.slice(0, 7)} to ${revision().slice(0, 7)}. Run ${restartCommand} in a terminal that stays open. It keeps this run's directory, fixture Accounts, and scratch folder.`);
  }
  if (!listener(3100).every((pid) => belongsTo(pid, state.appPid))) {
    throw new Error("The app port belongs to another process.");
  }
  const response = await fetch(`${url}/login`, { signal: AbortSignal.timeout(15000), redirect: "manual" });
  if (response.status !== 200 || !(await response.text()).includes("Log in")) throw new Error("Login page is not healthy.");
  await postgres((db) => db.execute(sql`select 1 from weekly_schedules limit 0`));
  return { healthy: true, url, postgresDatabase: state.postgresDatabase, revision: state.revision, next: JSON.parse(readFileSync(resolve(root, "node_modules/next/package.json"))).version };
}

function existingDatabase(name) {
  const admin = createPostgresConnection({ database: "postgres" });
  return {
    name, setting: postgresSettingForDatabase(name),
    cleanup: async () => {
      try { await admin.db.execute(sql`drop database ${sql.identifier(name)} with (force)`); } finally { await admin.close(); }
    },
  };
}

async function launch(previous) {
  if (!previous && existsSync(statePath)) throw new Error("Choose a new run directory. Evidence directories cannot be reused.");
  const lock = resolve(root, ".next/dev/lock");
  if (existsSync(lock)) {
    const owner = z.object({ pid: z.number().int().positive() }).parse(JSON.parse(readFileSync(lock, "utf8")));
    let alive = true;
    try { process.kill(owner.pid, 0); } catch (error) { if (error.code === "ESRCH") alive = false; else throw error; }
    if (alive) throw new Error("Another process may own the Next dev lock. Stop your own instance or use a separate checkout.");
    // Leave stale-lock recovery to Next itself. Never delete another run's lock.
  }
  await freePort(3100);
  mkdirSync(run, { recursive: true });
  const children = [];
  let stopping = false;
  let state;
  let postgresDatabase;
  const start = (program, args, log, env, { exits = false } = {}) => {
    const fd = openSync(resolve(run, log), "a");
    const child = spawn(program, args, { cwd: root, detached: true, stdio: ["ignore", fd, fd], env });
    children.push(child);
    child.on("error", (error) => { console.error(error.message); void stop(1); });
    if (!exits) child.on("exit", (code) => { if (!stopping) { console.error(`${program} exited with ${code}`); void stop(1); } });
    return child;
  };
  async function stop(code, { handOff = false } = {}) {
    if (stopping) return;
    stopping = true;
    const stopped = [];
    for (const child of [...children].reverse()) {
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        const exited = new Promise((done) => child.once("exit", done));
        try { process.kill(-child.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
        await Promise.race([exited, delay(8000)]);
        if (child.exitCode === null && child.signalCode === null) {
          try { process.kill(-child.pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; }
          await exited;
        }
      }
      stopped.push(child.pid ?? null);
    }
    if (state && (handOff || previous && code !== 0 && state.status !== "ready")) {
      save("instance.json", { ...state, status: "restarting" });
      console.log(handOff ? "Stopped the app for restart. The database and scratch folder stay for the new supervisor."
        : `The restart failed. The database and scratch folder stay: fix the cause, then run restart again, or run cleanup.`);
      process.exit(code);
    }
    if (postgresDatabase) await postgresDatabase.cleanup();
    rmSync(resolve(run, "scratch"), { recursive: true, force: true });
    if (state) save("instance.json", { ...state, status: "stopped" });
    save("cleanup.json", { stoppedPids: stopped, scratchRemoved: !existsSync(resolve(run, "scratch")), finishedAt: new Date().toISOString() });
    console.log(`Stopped this run. Evidence remains at ${run}`);
    process.exit(code);
  }
  process.on("SIGINT", () => void stop(0));
  process.on("SIGTERM", () => void stop(0));
  process.on("SIGUSR2", () => void stop(0, { handOff: true }));
  try {
    let authSecret, emailHashSecret;
    if (previous) {
      state = { ...previous, supervisorPid: process.pid, status: "starting" };
      save("instance.json", state);
      postgresDatabase = existingDatabase(previous.postgresDatabase);
      const connection = createPostgresConnection({ database: previous.postgresDatabase });
      try { await applyPostgresMigrations({ db: connection.db }); } finally { await connection.close(); }
      authSecret = readFileSync(resolve(run, "scratch/auth-secret"), "utf8");
      emailHashSecret = readFileSync(resolve(run, "scratch/email-hash-secret"), "utf8");
    } else {
      postgresDatabase = await createPostgresTestDatabase();
      authSecret = randomBytes(32).toString("base64");
      mkdirSync(resolve(run, "scratch"), { recursive: true });
      writeFileSync(resolve(run, "scratch/auth-secret"), authSecret, { mode: 0o600 });
      emailHashSecret = randomBytes(32).toString("base64");
      writeFileSync(resolve(run, "scratch/email-hash-secret"), emailHashSecret, { mode: 0o600 });
    }
    const production = previous ? previous.production : extra[0] === "--production";
    const appEnv = { ...process.env, NODE_ENV: production ? "production" : "development", DATABASE_URL: postgresDatabase.setting,
      AUTH_SECRET: authSecret, EMAIL_HASH_SECRET: emailHashSecret, AUTH_URL: url, NEXTAUTH_URL: url, AUTH_TRUST_HOST: "true", SITE_URL: url, RESEND_API_KEY: "", EMAIL_FROM: "",
      AUTH_GOOGLE_ID: "", AUTH_GOOGLE_SECRET: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
      ANTHROPIC_API_KEY: "", SCAN_SPEND_WARNING_PING_URL: "", SCAN_LIMIT_REACHED_PING_URL: "", SCREENSHOT_EXTRACTOR: process.env.VERIFY_SCREENSHOT_EXTRACTOR ?? "fake", VERCEL_ENV: "development", NEXT_TELEMETRY_DISABLED: "1" };
    const next = resolve(root, "node_modules/next/dist/bin/next");
    if (production) {
      const build = start(process.execPath, [next, "build"], "build.log", appEnv, { exits: true });
      const [code] = await new Promise((done) => build.once("exit", (...result) => done(result)));
      if (code !== 0) throw new Error("next build failed. Read build.log.");
    }
    const app = start(process.execPath, [next, production ? "start" : "dev", "--hostname", "127.0.0.1", "--port", "3100"], "app.log", appEnv);
    state = { root, run, url, production, postgresDatabase: postgresDatabase.name, supervisorPid: process.pid, appPid: app.pid, revision: revision(), status: "starting" };
    save("instance.json", state);
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        const response = await fetch(`${url}/login`, { signal: AbortSignal.timeout(1000) });
        if (response.status === 200 && (await response.text()).includes("Log in")) {
          state.status = "ready";
          save("instance.json", state);
          console.log(`Ready: ${url}\nRun: ${run}\nStop with Ctrl+C or local.mjs cleanup ${directory}${previous ? "\nRestarted on the current commit with the same database, fixture Accounts, and scratch folder." : ""}`);
          return;
        }
      } catch { /* Readiness retries stop at the deadline below. */ }
      await delay(500);
    }
    throw new Error("DrillMap did not become ready. Read app.log.");
  } catch (error) {
    console.error(error.cause?.message ? `${error.message}\nCause: ${error.cause.message}` : error.message);
    await stop(1);
  }
}

if (command === "launch") await launch();
if (command === "restart") {
  let previous = loadState();
  if (previous.status === "stopped") throw new Error("This run was cleaned up and its database dropped. Launch a new run.");
  if (previous.status !== "restarting") {
    assertSupervisor(previous);
    process.kill(previous.supervisorPid, "SIGUSR2");
    for (let attempt = 0; attempt < 100 && !["restarting", "stopped"].includes(loadState().status); attempt++) await delay(250);
    previous = loadState();
    if (previous.status !== "restarting") throw new Error(`The running supervisor did not hand over the run (status: ${previous.status}). Run cleanup, then launch a new run.`);
  }
  await launch(previous);
}
if (command === "doctor") console.log(JSON.stringify(await doctor(), null, 2));
if (command === "inspect") {
  await doctor();
  const records = await postgres(async (db) => {
    const result = {};
    result.accounts = (await db.execute(sql`select id, email, name, role, simulated_date, disabled_at, session_version from accounts`)).rows;
    for (const name of ["students", "billing_records", "analytics_snapshots", "practice_test_results", "weekly_schedules", "activity_check_ins", "action_counters"]) {
      result[name] = (await db.execute(sql`select * from ${sql.identifier(name)}`)).rows;
    }
    return result;
  });
  console.log(JSON.stringify(records, null, 2));
}
if (command === "seed") {
  await doctor();
  const [role, email, onboarding] = extra;
  process.env.DATABASE_URL = postgresSettingForDatabase(loadState().postgresDatabase);
  const { createAccount } = await tsImport("../../../../src/lib/accountRepository.ts", import.meta.url);
  const { getPostgresDatabase } = await tsImport("../../../../src/lib/postgres.ts", import.meta.url);
  const { createStudent } = await tsImport("../../../../src/lib/studentRepository.ts", import.meta.url);
  const { studentProfileSchema } = await tsImport("../../../../src/lib/studentProfile.ts", import.meta.url);
  // The feature map's baseline onboarding answers.
  const profile = studentProfileSchema.parse({
    platform: "7Sage", currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01", preferredPracticeTestDay: "SATURDAY",
    accommodationMultiplier: 1,
    dailyCapacityMinutes: Object.fromEntries(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"].map((day) => [day, day === "SATURDAY" ? 150 : 90])),
  });
  try {
    const account = await createAccount({ name: email.split("@")[0], email, googleId: `verify-google-${randomBytes(12).toString("hex")}` });
    if (!account) throw new Error(`An Account already exists for ${email}. Choose another email.`);
    if (role === "admin") await getPostgresDatabase().execute(sql`update accounts set role = 'admin' where id = ${account.id}`);
    const onboarded = onboarding !== "--not-onboarded";
    if (onboarded && !(await createStudent(account.id, profile))) throw new Error(`No student saved for ${email}.`);
    if (onboarded && role === "student") {
      await getPostgresDatabase().execute(sql`
        insert into billing_records (account_id, stripe_customer_id, stripe_subscription_id, plan, stripe_status, first_charge_succeeded)
        values (${account.id}, ${`cus_verify_${account.id.replaceAll("-", "")}`}, ${`sub_verify_${account.id.replaceAll("-", "")}`}, 'weekly', 'active', true)
      `);
    }
    console.log(JSON.stringify({ email, role, accountId: account.id, onboarded }, null, 2));
  } finally { await closePostgresDatabase(); }
}
if (command === "session") {
  await doctor();
  process.env.DATABASE_URL = postgresSettingForDatabase(loadState().postgresDatabase);
  const { findAccountByEmail } = await tsImport("../../../../src/lib/accountRepository.ts", import.meta.url);
  const { encode } = await import("next-auth/jwt");
  try {
    const account = await findAccountByEmail(extra[0]);
    if (!account) throw new Error(`No Account exists for ${extra[0]}.`);
    const name = "authjs.session-token";
    const value = await encode({
      token: {
        id: account.id, email: account.email, name: account.name,
        sessionVersion: account.sessionVersion, signedInAt: Math.floor(Date.now() / 1000) - Number(extra[2] ?? 0) * 60,
      },
      secret: readFileSync(resolve(run, "scratch/auth-secret"), "utf8"), salt: name, maxAge: 60 * 60,
    });
    console.log(JSON.stringify({ name, value, url }, null, 2));
  } finally { await closePostgresDatabase(); }
}
const fixtureStripeId = (prefix) => sql.raw(`'${prefix}_verify_' || replace(id::text, '-', '')`);
if (command === "plan" && ["start", "end"].includes(extra[1])) {
  await doctor();
  const [email, change] = extra;
  process.env.EMAIL_HASH_SECRET = readFileSync(resolve(run, "scratch/email-hash-secret"), "utf8");
  const { emailHash } = await tsImport("../../../../src/lib/emailHash.ts", import.meta.url);
  const { freeWeekEnd } = await tsImport("../../../../src/lib/planStatus.ts", import.meta.url);
  let plan = "none";
  const written = await postgres((db) => db.transaction(async (tx) => {
    if (change === "end") return tx.execute(sql`delete from billing_records where account_id = (select id from accounts where email = ${email})`);
    const alreadyUsedFreeWeek = await tx.execute(sql`select 1 from used_free_weeks where email_hash = ${emailHash(email)}`);
    plan = alreadyUsedFreeWeek.rowCount ? "paid" : "free week";
    const started = await tx.execute(plan === "paid" ? sql`
      insert into billing_records (account_id, stripe_customer_id, stripe_subscription_id, plan, stripe_status, first_charge_succeeded)
      select id, ${fixtureStripeId("cus")}, ${fixtureStripeId("sub")}, 'weekly', 'active', true from accounts where email = ${email}
      on conflict (account_id) do nothing
    ` : sql`
      insert into billing_records (account_id, stripe_customer_id, stripe_subscription_id, plan, stripe_status, free_week_ends_at)
      select id, ${fixtureStripeId("cus")}, ${fixtureStripeId("sub")}, 'weekly', 'trialing', ${freeWeekEnd(new Date()).toISOString()} from accounts where email = ${email}
      on conflict (account_id) do nothing
    `);
    if (started.rowCount === 1 && plan === "free week") await tx.execute(sql`insert into used_free_weeks (email_hash) values (${emailHash(email)}) on conflict do nothing`);
    return started;
  }));
  if (written.rowCount !== 1) {
    throw new Error(`No plan ${change === "start" ? "started" : "ended"} for ${email}: no such Account, or it ${change === "start" ? "already has" : "has no"} billing record.`);
  }
  console.log(JSON.stringify({ email, plan }, null, 2));
}
if (command === "plan" && !["start", "end"].includes(extra[1])) {
  await doctor();
  const [email, change, , daysAgo] = extra;
  const { savedBillingState, subscriptionSchema } = await tsImport("../../../../src/lib/stripeMessages.ts", import.meta.url);
  const { planStatus } = await tsImport("../../../../src/lib/planStatus.ts", import.meta.url);
  const { billingRecords } = await tsImport("../../../../src/lib/postgresSchema.ts", import.meta.url);
  const { eq } = await import("drizzle-orm");
  const now = new Date();
  const backdatedAt = new Date(now.getTime() - Number(daysAgo ?? 0) * 24 * 60 * 60 * 1000);
  const result = await postgres((db) => db.transaction(async (tx) => {
    const [account] = (await tx.execute(sql`select id, role from accounts where email = ${email}`)).rows;
    if (!account) throw new Error(`No Account exists for ${email}.`);
    const [record] = await tx.select().from(billingRecords).where(eq(billingRecords.accountId, account.id)).for("update");
    if (!record) throw new Error(`${email} has no billing record. Run plan start first.`);
    const stripeSends = {
      "renewal-failed": [record.stripeStatus === "active" && record.firstChargeSucceeded && !record.cancelAtPeriodEnd, "a paid plan that renews, such as a newly seeded student's"],
      unpaid: [record.stripeStatus === "past_due" && record.renewalFailedAt !== null, "a retrying plan: run renewal-failed first"],
      cancel: [["trialing", "active", "past_due"].includes(record.stripeStatus) && !record.cancelAtPeriodEnd, "a free week, paid, or retrying plan that is not cancelled yet"],
      "cancelled-by-stripe": [record.stripeStatus !== "canceled" && (record.cancelAtPeriodEnd || record.stripeStatus === "past_due") && !(backdatedAt < record.renewalFailedAt),
        "a cancelled or retrying plan, at or after its failed renewal: run cancel or renewal-failed first"],
    };
    const [allowed, needs] = stripeSends[change];
    if (!allowed) throw new Error(`Stripe sends ${change} only for ${needs}. ${email}'s plan is ${record.stripeStatus}${record.cancelAtPeriodEnd ? ", cancelled" : ""}.`);
    const nextRenewal = (from) => {
      const end = new Date(from);
      if (record.plan === "weekly") end.setUTCDate(end.getUTCDate() + 7); else end.setUTCMonth(end.getUTCMonth() + 1);
      return end;
    };
    const unixSeconds = (date) => date && Math.floor(date.getTime() / 1000);
    const interval = record.plan === "weekly" ? "week" : "month";
    const items = (start, end) => ({ data: [{ current_period_start: unixSeconds(start), current_period_end: unixSeconds(end), price: { recurring: { interval, interval_count: 1 } } }] });
    const invoice = (failedAt) => failedAt && { created: unixSeconds(failedAt), status_transitions: { finalized_at: unixSeconds(failedAt) } };
    const periodEnd = record.stripeStatus === "trialing" ? record.freeWeekEndsAt
      : record.paidPeriodEndsAt > now ? record.paidPeriodEndsAt : nextRenewal(now);
    const subscription = {
      id: record.stripeSubscriptionId, customer: record.stripeCustomerId, status: record.stripeStatus, created: unixSeconds(now),
      metadata: { account_id: account.id }, trial_start: null, trial_end: unixSeconds(record.freeWeekEndsAt), ended_at: null, cancel_at: null,
      cancel_at_period_end: record.cancelAtPeriodEnd, cancellation_details: { reason: record.cancellationReason },
      items: items(record.renewalFailedAt ?? now, periodEnd),
      latest_invoice: invoice(record.renewalFailedAt),
      ...{
        "renewal-failed": () => ({ status: "past_due", latest_invoice: invoice(backdatedAt), items: items(backdatedAt, nextRenewal(backdatedAt)) }),
        unpaid: () => ({ status: "unpaid" }),
        cancel: () => ({ cancel_at_period_end: true, cancellation_details: { reason: "cancellation_requested" } }),
        "cancelled-by-stripe": () => ({
          status: "canceled", ended_at: unixSeconds(backdatedAt),
          trial_end: record.freeWeekEndsAt && unixSeconds(record.freeWeekEndsAt < backdatedAt ? record.freeWeekEndsAt : backdatedAt),
          cancellation_details: { reason: record.cancelAtPeriodEnd ? "cancellation_requested" : "payment_failed" },
        }),
      }[change](),
    };
    const state = savedBillingState(subscriptionSchema.parse(subscription), record, record.firstChargeSucceeded, "message");
    await tx.update(billingRecords).set(state).where(eq(billingRecords.accountId, account.id));
    return { status: planStatus(account.role, state, now), billingRecord: state };
  }));
  console.log(JSON.stringify({ email, change, ...result }, null, 2));
}
if (command === "reset-signup-limit") {
  await doctor();
  const cleared = await postgres((db) => db.execute(sql`delete from action_counters where action = 'signupFromIpAddress'`));
  console.log(JSON.stringify({ action: "signupFromIpAddress", clearedRows: cleared.rowCount }, null, 2));
}
if (command === "logs") {
  const log = readFileSync(resolve(run, "app.log"));
  const from = Number(extra[1] ?? 0);
  if (from > log.length) throw new Error(`app.log has ${log.length} bytes. Use --from ${log.length} or less.`);
  console.log(JSON.stringify({ from, to: log.length, errors: serverErrors(log.subarray(from).toString("utf8")) }, null, 2));
}
if (command === "cleanup") {
  const state = loadState();
  if (state.status === "stopped") { console.log("Already stopped. Evidence retained."); }
  else if (state.status === "restarting") {
    await existingDatabase(state.postgresDatabase).cleanup();
    rmSync(resolve(run, "scratch"), { recursive: true, force: true });
    save("instance.json", { ...state, status: "stopped" });
    save("cleanup.json", { stoppedPids: [], scratchRemoved: !existsSync(resolve(run, "scratch")), finishedAt: new Date().toISOString() });
    console.log(`Cleanup complete. Evidence remains at ${run}`);
  }
  else {
    assertSupervisor(state);
    process.kill(state.supervisorPid, "SIGTERM");
    for (let attempt = 0; attempt < 100 && loadState().status !== "stopped"; attempt++) await delay(250);
    if (loadState().status !== "stopped") throw new Error("Cleanup did not finish. Inspect the supervisor before retrying.");
    console.log(`Cleanup complete. Evidence remains at ${run}`);
  }
}
