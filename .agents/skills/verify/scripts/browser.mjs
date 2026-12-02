import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const helper = resolve(root, ".agents/skills/verify/scripts/local.mjs");
// The dev-only Next devtools overlay inserts <style> elements without the CSP nonce.
const NEXT_DEVTOOLS_CHUNK = /\/_next\/static\/chunks\/node_modules_next_dist_compiled_next-devtools_[^/?#]*\.js(?:[?#]|$)/;

export function isAppCspViolation(text, sourceUrl) {
  return text.includes("Content Security Policy") && !NEXT_DEVTOOLS_CHUNK.test(sourceUrl);
}

// Playwright hides the caret by styling every text field. React compares a field's attributes when it hydrates
// the field, and records its fiber on the field in the same step, so a field with a fiber is safe to style.
export function editableFieldsHydrated(root = document) {
  return [...root.querySelectorAll("input,textarea,[contenteditable]")]
    .every((field) => Object.keys(field).some((key) => key.startsWith("__reactFiber$")));
}

export function chromiumLaunchOptions({ showScrollbars = false } = {}) {
  return showScrollbars ? { headless: true, ignoreDefaultArgs: ["--hide-scrollbars"] } : { headless: true };
}

export function freeDriveName(run, name) {
  let chosen = name;
  for (let number = 2; existsSync(resolve(run, chosen)); number++) chosen = `${name}-${number}`;
  return chosen;
}

export async function drive(directory, name, steps, options) {
  if (!directory || !/^[a-z0-9-]+$/.test(name ?? "")) throw new Error("Usage: drive(.verification/evidence/<run-name>, <lowercase-drive-name>, steps[, { showScrollbars: true }])");
  const run = resolve(root, directory);
  const base = resolve(root, ".verification/evidence");
  if (!relative(base, run) || relative(base, run).startsWith("..")) throw new Error("Use a directory below .verification/evidence/.");
  const chosen = freeDriveName(run, name);
  if (chosen !== name) console.error(`${name} already exists in this run, so this drive saves to ${chosen}.`);
  const out = resolve(run, chosen);
  mkdirSync(out);
  const local = (command, ...args) => JSON.parse(execFileSync(process.execPath, [helper, command, directory, ...args], { cwd: root, encoding: "utf8" }));
  const save = (file, value) => writeFileSync(resolve(out, file), JSON.stringify(value, null, 2) + "\n");
  const healthy = local("doctor");
  const logStart = statSync(resolve(run, "app.log")).size;
  const modulePath = process.env.VERIFY_PLAYWRIGHT_MODULE || resolve(run, "scratch/tools/node_modules/playwright/index.mjs");
  const { chromium } = await import(pathToFileURL(modulePath).href);
  const browser = await chromium.launch(chromiumLaunchOptions(options));
  const actions = [];
  const sessions = [];

  async function session(label) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, recordVideo: { dir: resolve(out, `video-${label}`) } });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    const page = await context.newPage();
    const found = { label, pageErrors: [], consoleErrors: [], cspViolations: [], failedRequests: [] };
    page.on("pageerror", (error) => found.pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") found.consoleErrors.push(message.text());
      if (isAppCspViolation(message.text(), message.location().url)) found.cspViolations.push(message.text());
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText;
      if (reason !== "net::ERR_ABORTED") found.failedRequests.push({ method: request.method(), url: request.url(), error: reason });
    });
    page.on("response", (response) => { if (response.status() >= 400) found.failedRequests.push({ method: response.request().method(), url: response.url(), status: response.status() }); });
    const log = (action) => actions.push({ at: new Date().toISOString(), session: label, action, url: page.url() });
    const tools = {
      page, context, log,
      goto: async (path) => { log(`Navigate to ${path}`); await page.goto(healthy.url + path); },
      signInAs: async (email, ...sessionArgs) => { log(`Set a minted session cookie for ${email}`); await context.addCookies([local("session", email, ...sessionArgs)]); },
      heading: (text) => page.getByRole("heading", { name: text, exact: true }).waitFor(),
      capture: async (file) => {
        // A full-page screenshot draws sticky elements where the current scroll puts them, so take it from the top.
        // A navigation in progress can refuse the scroll; the screenshot is still worth taking then.
        const scroll = await page.evaluate(() => { const at = [window.scrollX, window.scrollY]; window.scrollTo({ left: 0, top: 0, behavior: "instant" }); return at; }).catch(() => null);
        const hydrated = await page.waitForFunction(editableFieldsHydrated, undefined, { timeout: 10_000 }).then(() => true, () => false);
        await page.screenshot({ path: resolve(out, `${file}.png`), fullPage: true, caret: hydrated ? "hide" : "initial" });
        if (scroll) await page.evaluate(([left, top]) => window.scrollTo({ left, top, behavior: "instant" }), scroll).catch(() => {});
        writeFileSync(resolve(out, `${file}.aria.txt`), await page.locator("body").ariaSnapshot());
      },
    };
    sessions.push({ context, found, tools });
    return tools;
  }

  const records = (file) => { const value = local("inspect"); save(`${file}.json`, value); return value; };
  const main = await session("main");
  let error;
  try {
    await steps({ ...main, url: healthy.url, records, local, newSession: session });
  } catch (caught) {
    error = caught;
    for (const { found, tools } of sessions) await tools.capture(`failure-${found.label}`).catch(() => {});
  }
  const cleanupErrors = [];
  const attempt = (work) => work().catch((caught) => cleanupErrors.push(caught.message));
  for (const { context, found } of sessions) {
    await attempt(() => context.tracing.stop({ path: resolve(out, `trace-${found.label}.zip`) }));
    await attempt(() => context.close());
  }
  await attempt(() => browser.close());
  if (!error && cleanupErrors.length) error = new Error(`Saving the browser evidence failed: ${cleanupErrors[0]}`);
  const pageErrors = sessions.flatMap(({ found }) => found.pageErrors);
  if (!error && pageErrors.length) error = new Error(`The page threw ${pageErrors.length} uncaught error(s). First: ${pageErrors[0]}`);
  const cspViolations = sessions.flatMap(({ found }) => found.cspViolations);
  if (!error && cspViolations.length) error = new Error(`The browser reported ${cspViolations.length} CSP violation(s). First: ${cspViolations[0]}`);
  const serverErrors = local("logs", "--from", String(logStart)).errors;
  const result = { passed: !error, error: error?.message, out, sessions: sessions.map(({ found }) => found), serverErrors, cleanupErrors };
  save("actions.json", actions);
  save("result.json", result);
  const count = (key) => result.sessions.reduce((total, found) => total + found[key].length, 0);
  console.log(JSON.stringify({ passed: result.passed, error: result.error, out, pageErrors: count("pageErrors"), consoleErrors: count("consoleErrors"), cspViolations: count("cspViolations"), failedRequests: count("failedRequests"), serverErrors: serverErrors.length }));
  if (error) throw error;
  return result;
}
