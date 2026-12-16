#!/usr/bin/env node
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { resolve, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { tsImport } from "tsx/esm/api";
import { serverErrors } from "./appLog.mjs";
import { historyOptions, pastWeekCopies } from "./history.mjs";

const stripePlanChanges = ["renewal-failed", "unpaid", "cancel", "cancelled-by-stripe"];
const localPlanChanges = ["start", "end-free-week", "end"];
const planChanges = [...localPlanChanges, "pay", ...stripePlanChanges];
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
    args: " student|admin <email> [--not-onboarded]\n       local.mjs seed <run-dir> history <email> --past-weeks <1-12>",
    valid: (extra) => ["student", "admin"].includes(extra[0]) && (extra.length === 2 || extra.length === 3 && extra[2] === "--not-onboarded")
      || extra[0] === "history" && /@/.test(extra[1] ?? "") && historyOptions(extra.slice(2)) !== null,
    does: "Create a fixture Account, onboarded with the feature map's baseline answers unless --not-onboarded. history gives a student who confirmed a weekly upload past weeks: --past-weeks copies their newest weekly schedule that has started to each earlier Monday, with the first third of its activities done. Prints JSON.",
    example: "seed \"$VERIFY_RUN_DIR\" history amy@example.test --past-weeks 2",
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
    does: "Stand in for the clock and for Stripe, which never runs locally. start starts the no-card free week the way a profile save or the next student page visit does, for a student with a profile, no plan, and an email that has not used a free week. end-free-week moves that free week's end to now, so the student is lapsed with the reason free week ended. pay finishes a Weekly Checkout that charges at once: a fake Stripe in the run's scratch folder holds the subscription, and the webhook's own save writes the billing record. It refuses an Admin or an Account that already has a billing record. end removes the billing record, as if Stripe ended the plan, so Account deletion can finish. For these four the JSON plan is 'free week', 'free week ended', 'paid', or 'ended'. The other changes change the subscription as Stripe would for that event, save it, and print the plan status the app now shows. renewal-failed: a paid plan's renewal failed, and Stripe retries for 7 days. unpaid: Stripe stopped retrying a retrying plan. cancel: the student cancels, and the plan ends at the paid period's end. cancelled-by-stripe: Stripe ended the plan, after a cancel or after failed payments. Each change refuses a plan Stripe could not send it for. --days-ago <n> backdates renewal-failed's failure or cancelled-by-stripe's end by n days. Prints JSON.",
    example: "plan \"$VERIFY_RUN_DIR\" verify-student@example.test renewal-failed --days-ago 6",
  },
  compare: {
    args: " [--as <email>] <path>...",
    valid: (extra) => compareOptions(extra) !== null,
    does: "Check that a refactor keeps pages the same. Captures each page's main-region accessibility tree on HEAD, on git merge-base HEAD origin/main, and on HEAD again, and prints which pages differ: drive's one-line summary, then the report as the last JSON document. For the merge-base pass it puts the base version of every file the branch changed back in the working tree, outside .agents/, and restores HEAD afterwards. Needs a dev run, and no uncommitted change to those files. --as signs in with a session cookie for that Account. Prints JSON.",
    example: "compare \"$VERIFY_RUN_DIR\" --as amy@example.test /progress /dashboard",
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
function compareOptions(words) {
  const signIn = words[0] === "--as" ? words[1] : undefined;
  const paths = signIn === undefined ? words : words.slice(2);
  if (words[0] === "--as" && !/@/.test(signIn ?? "")) return null;
  if (paths.length === 0 || !paths.every((path) => path.startsWith("/"))) return null;
  return { signIn, paths };
}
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

async function fakeStripe(work) {
  const state = loadState();
  process.env.DATABASE_URL = postgresSettingForDatabase(state.postgresDatabase);
  process.env.EMAIL_HASH_SECRET = readFileSync(resolve(run, "scratch/email-hash-secret"), "utf8");
  const plans = await tsImport("./fakeStripePlan.ts", import.meta.url);
  return plans.withFakeStripe(resolve(run, "scratch/fake-stripe.json"), (stripe) => work(plans, stripe));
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
    for (const name of ["students", "free_weeks", "billing_records", "analytics_snapshots", "practice_test_results", "weekly_schedules", "activity_check_ins", "action_counters"]) {
      result[name] = (await db.execute(sql`select * from ${sql.identifier(name)}`)).rows;
    }
    return result;
  });
  console.log(JSON.stringify(records, null, 2));
}
if (command === "compare") {
  if (loadState().production) throw new Error("compare needs a dev run, because a production build does not pick up the base files. Launch a run without --production.");
  const { signIn, paths } = compareOptions(extra);
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const base = git("merge-base", "HEAD", "origin/main");
  const changes = git("diff", "--name-status", "--no-renames", base, "HEAD", "--", ".", ":(exclude).agents/").split("\n").filter(Boolean).map((line) => line.split("\t"));
  const files = changes.map(([, file]) => file);
  if (files.length === 0) throw new Error(`HEAD changes no file outside .agents/ since ${base.slice(0, 7)}, so the pages cannot differ.`);
  const unsafe = files.filter((file) => file.startsWith("migrations/") || /(^|\/)package(-lock)?\.json$/.test(file));
  if (unsafe.length) throw new Error(`The branch changes ${unsafe.join(", ")}. The base code would run against this branch's database schema or packages, so compare cannot judge it.`);
  const uncommitted = git("status", "--porcelain", "--", ...files);
  if (uncommitted) throw new Error(`Commit these changes first. compare puts HEAD's version of each changed file back, which would lose them:\n${uncommitted}`);
  const onHead = changes.filter(([status]) => status !== "D").map(([, file]) => file);
  let swapped = false;
  const restoreHead = () => {
    if (!swapped) return;
    if (onHead.length) git("restore", "--source=HEAD", "--worktree", "--", ...onHead);
    for (const [status, file] of changes) if (status === "D") rmSync(resolve(root, file), { force: true });
    swapped = false;
  };
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { restoreHead(); process.exit(1); });
  const { drive } = await import("./browser.mjs");
  const passes = ["head", "base", "head-again"];
  const pages = paths.map((path, index) => ({ path, name: `${index + 1}-${path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"}`, trees: {}, shots: {} }));
  let result;
  try {
    result = await drive(directory, "compare", async ({ page, goto, signInAs, log }) => {
      if (signIn) await signInAs(signIn);
      for (const pass of passes) {
        if (pass === "base") {
          swapped = true;
          git("restore", `--source=${base}`, "--worktree", "--", ...files);
          log(`Put the ${base.slice(0, 7)} version of ${files.length} changed file(s) in the working tree`);
        }
        if (pass === "head-again") { restoreHead(); log("Put HEAD's version back"); }
        // Next dev reloads a changed file on the next request once its watcher has seen the change.
        if (pass !== "head") await delay(3000);
        for (const entry of pages) {
          await goto(entry.path);
          await page.waitForLoadState("networkidle");
          const main = page.getByRole("main");
          entry.trees[pass] = await (await main.count() === 1 ? main : page.locator("body")).ariaSnapshot();
          entry.shots[pass] = await page.screenshot();
        }
      }
    });
  } finally { restoreHead(); }
  const report = pages.map(({ path, name, trees, shots }) => {
    for (const pass of passes) {
      mkdirSync(resolve(result.out, pass), { recursive: true });
      writeFileSync(resolve(result.out, pass, `${name}.aria.txt`), trees[pass] + "\n");
      writeFileSync(resolve(result.out, pass, `${name}.png`), shots[pass]);
    }
    if (trees.head !== trees["head-again"]) return { path, result: "unstable", note: "HEAD gave two different trees, so this page cannot be compared." };
    if (trees.head === trees.base) return { path, result: "same" };
    const diff = spawnSync("diff", ["-u", "--label", `${base.slice(0, 7)} ${path}`, "--label", `HEAD ${path}`, resolve(result.out, "base", `${name}.aria.txt`), resolve(result.out, "head", `${name}.aria.txt`)], { encoding: "utf8" }).stdout;
    writeFileSync(resolve(result.out, `${name}.diff`), diff);
    return { path, result: "differs", diff: resolve(result.out, `${name}.diff`) };
  });
  writeFileSync(resolve(result.out, "compare.json"), JSON.stringify({ base, changedFiles: files, pages: report }, null, 2) + "\n");
  console.log(JSON.stringify({ base, changedFiles: files.length, out: result.out, differs: report.filter((entry) => entry.result !== "same").map(({ path, result }) => `${path} (${result})`), pages: report }, null, 2));
}
if (command === "seed" && extra[0] === "history") {
  await doctor();
  const [, email] = extra;
  const { pastWeeks } = historyOptions(extra.slice(2));
  const { DAY_ORDER } = await tsImport("../../../../src/lib/engine.ts", import.meta.url);
  const { currentWeekInTimezone, scheduleActivityId } = await tsImport("../../../../src/lib/currentWeeklySchedule.ts", import.meta.url);
  const { SCHEDULE_TIMEZONE } = await tsImport("../../../../src/lib/scheduleTimezone.ts", import.meta.url);
  const activityIds = (schedule) => DAY_ORDER.flatMap((day) => schedule.days[day].activities.map((_, index) => scheduleActivityId(day, index)));
  const result = await postgres((db) => db.transaction(async (tx) => {
    const [student] = (await tx.execute(sql`
      select accounts.id as account_id, accounts.simulated_date::text as simulated_date, students.id as student_id from accounts join students on students.account_id = accounts.id where accounts.email = ${email}
    `)).rows;
    if (!student) throw new Error(`No onboarded student for ${email}. Seed one first.`);
    // A weekend upload saves next week's schedule, which must not be copied onto this week.
    const thisMonday = currentWeekInTimezone(student.simulated_date ? new Date(`${student.simulated_date}T12:00:00Z`) : new Date(), SCHEDULE_TIMEZONE);
    const copied = [];
    const [source] = (await tx.execute(sql`
      select id, week_start_date::text as week_start_date, generated_at, schedule from weekly_schedules
      where student_id = ${student.student_id} and week_start_date <= ${thisMonday} order by week_start_date desc limit 1
    `)).rows;
    if (!source) throw new Error(`${email} has no weekly schedule for the week of ${thisMonday} or earlier to copy. Confirm a weekly upload as ${email} on a Monday to Friday first, as features/weekly-schedule.md says: a Saturday or Sunday upload plans next week. An Admin can move to a weekday with the Walkthrough.`);
    for (const copy of pastWeekCopies({ weekStartDate: source.week_start_date, generatedAt: source.generated_at, schedule: source.schedule }, pastWeeks, activityIds)) {
      const [saved] = (await tx.execute(sql`
        insert into weekly_schedules (student_id, week_start_date, generated_at, schedule, source_snapshot_ids, generation_inputs, policy_version)
        select student_id, ${copy.weekStartDate}, ${copy.generatedAt.toISOString()}, ${JSON.stringify(copy.schedule)}::jsonb, source_snapshot_ids, generation_inputs, policy_version
        from weekly_schedules where id = ${source.id}
        on conflict (student_id, week_start_date) do nothing returning id
      `)).rows;
      if (!saved) throw new Error(`${email} already has a weekly schedule for the week of ${copy.weekStartDate}. Nothing was written.`);
      for (const { activityId, status } of copy.checkIns) {
        await tx.execute(sql`insert into activity_check_ins (schedule_id, activity_id, status) values (${saved.id}, ${activityId}, ${status})`);
      }
      copied.push({ weekStartDate: copy.weekStartDate, done: copy.checkIns.filter(({ status }) => status === "completed").length, activities: copy.checkIns.length });
    }
    return { email, pastWeeks: copied };
  }));
  console.log(JSON.stringify(result, null, 2));
}
if (command === "seed" && extra[0] !== "history") {
  await doctor();
  const [role, email, onboarding] = extra;
  process.env.DATABASE_URL = postgresSettingForDatabase(loadState().postgresDatabase);
  process.env.EMAIL_HASH_SECRET = readFileSync(resolve(run, "scratch/email-hash-secret"), "utf8");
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
    if (onboarded && role === "student") await fakeStripe((plans, stripe) => plans.payForPlan(stripe, email, new Date()));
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
if (command === "plan" && localPlanChanges.includes(extra[1])) {
  await doctor();
  const [email, change] = extra;
  process.env.DATABASE_URL = postgresSettingForDatabase(loadState().postgresDatabase);
  process.env.EMAIL_HASH_SECRET = readFileSync(resolve(run, "scratch/email-hash-secret"), "utf8");
  const { startMissedFreeWeek } = await tsImport("../../../../src/lib/freeWeek.ts", import.meta.url);
  const account = sql`(select id from accounts where email = ${email})`;
  const changes = {
    start: { plan: "free week", write: async () => {
      const [row] = (await postgres((db) => db.execute(sql`select id from accounts where email = ${email}`))).rows;
      return { rowCount: row && await startMissedFreeWeek(row.id, new Date()) ? 1 : 0 };
    } },
    "end-free-week": { plan: "free week ended", write: () => postgres((db) => db.execute(sql`update free_weeks set ends_at = now() where account_id = ${account}`)) },
    end: { plan: "ended", write: () => postgres((db) => db.execute(sql`delete from billing_records where account_id = ${account}`)) },
  };
  try {
    const written = await changes[change].write();
    if (written.rowCount !== 1) throw new Error(`No ${change} for ${email}: no such Account, or its plan does not allow ${change}.`);
  } finally { await closePostgresDatabase(); }
  console.log(JSON.stringify({ email, plan: changes[change].plan }, null, 2));
}
if (command === "plan" && extra[1] === "pay") {
  await doctor();
  await fakeStripe((plans, stripe) => plans.payForPlan(stripe, extra[0], new Date()));
  console.log(JSON.stringify({ email: extra[0], plan: "paid" }, null, 2));
}
if (command === "plan" && stripePlanChanges.includes(extra[1])) {
  await doctor();
  const [email, change, , daysAgo] = extra;
  const now = new Date();
  const backdatedAt = new Date(now.getTime() - Number(daysAgo ?? 0) * 24 * 60 * 60 * 1000);
  const result = await fakeStripe((plans, stripe) => plans.changePlan(stripe, email, change, backdatedAt, now));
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
