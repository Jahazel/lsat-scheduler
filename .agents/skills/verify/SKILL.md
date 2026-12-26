---
name: verify
description: "Verify DrillMap's web app through a real browser. Use for the landing page, page motion, the legal pages, sign-up, Account sessions, onboarding, study settings, analytics approval, weekly schedules, activity check-ins, Progress, Admin controls, and component looks (focus rings, error and state colours) after behavior changes. For a refactor, its first section, Check a refactor, gives the same-output check."
---

# Verify DrillMap

## Check a refactor

Read only this section when the change should not alter what the app does: a move, a rename, a split, an extracted helper, or test-only edits. To compare pages before and after, run `local.mjs compare` as [Refactor: same output](#refactor-same-output) says. Do not write a page-walking script: the app refuses a request that changes something (any method but `GET`, `HEAD`, or `OPTIONS`) without the site's own `Origin` header (`src/lib/requestPolicy.ts`).

A refactor that changes no page file uses [Reuse a passing run](#reuse-a-passing-run), with the tests as the same-output check. Run from the repository root:

```bash
git diff --stat "$(git merge-base HEAD origin/main)"
npm run lint && npm run typecheck
npm test
npm run test:postgres   # only when the change touches database code or tests/postgres/
```

Same output means every changed file is code or tests whose runtime behavior stays the same, and all three test commands pass with no test changed to expect something new. Write a `Reuse` note in place of a browser run: the revision, the changed files, why no behavior changed, and the passing commands. When there is no earlier passing run, as on a fresh computer, put the note in the PR's evidence. Launch no browser run.

When a changed test now expects a different result, or the diff touches what a user sees, what is saved, or who may do it, the change is not a refactor: read the rest of this skill and drive the affected entry points.

When a check needs the database, these are the names: `accounts.id` and `accounts.email`; `students.account_id` points to `accounts.id`; `billing_records.account_id` points to `accounts.id`; `weekly_schedules.student_id` points to `students.id`. No table has a `user_id` column. `local.mjs inspect` reads these tables without SQL.

Read [the feature index](features/README.md), then the files for the changed behavior. Drive every entry point listed for that behavior. Report untested entry points separately. Use the domain terms in `GLOSSARY.md`.

## Reuse a passing run

A full run is needed once per behavior change. Before a new launch, compare the code with the last passing run's revision or working tree. When the difference changes no runtime behavior, reuse that run without a launch. Examples are comments, renames, an inlined constant, and test-only edits. Append a `Reuse` section to that run's `result.md` with the current revision, the changed files, and why no behavior changed. Verify all affected entry points for any change to app code that alters what a user sees, what is saved, or who may do it. Use the healthy existing run when it meets their preconditions; launch a new run when required by Doctor or isolation needs.

Keep a healthy isolated run and suitable fixture Accounts through implementation, review, and required fixes. Reuse existing Accounts and records when they meet the next check's preconditions. Create fresh fixtures for checks that require empty state. Reusing setup does not reuse proof: rerun affected entry points after behavior changes. Respect Doctor's restart rules. Perform final cleanup when the task finishes or stops, and record unfinished checks.

## Launch

Run from the repository root. Prerequisites are installed npm dependencies, Node.js, a loopback Postgres 17 server, and the `ps` command with `lsof` on macOS or `ss` on Linux. Use the README's local setup if a prerequisite is missing. All app paths use Postgres. There is no existing end-to-end browser suite. Vitest tests cover components and scheduling rules, and do not replace this browser proof.

Set `DATABASE_URL` to a loopback Postgres owner connection in the shell. The README's `postgres` user is the Docker container's owner. A Homebrew Postgres install has no `postgres` role; its owner is the macOS user, for example `postgresql://$USER@127.0.0.1:5432/postgres`. The helper refuses remote hosts, creates a random database, applies migrations, and drops only that database on cleanup. It overrides the app connection before Next loads `.env.local`. No connection setting is written into evidence. Use the same shell setting for launch, Doctor, inspect, and cleanup.

Create a new run name and start the executable helper in a terminal session that stays open:

```bash
VERIFY_RUN_DIR=".verification/evidence/$(date -u +%Y%m%dT%H%M%SZ)"
./.agents/skills/verify/scripts/local.mjs launch "$VERIFY_RUN_DIR"
```

Retain the printed absolute run directory across terminal calls. Readiness is the `Ready: http://127.0.0.1:3100` line. It requires `/login` to return HTTP 200 with `Log in`. The helper runs the repo's `next dev` command with `--hostname 127.0.0.1 --port 3100`.

The helper sets a fresh in-memory Auth.js secret and local callback URLs. It overrides Google credentials, `ANTHROPIC_API_KEY`, and the spend alert addresses `SCAN_SPEND_WARNING_PING_URL` and `SCAN_LIMIT_REACHED_PING_URL` with empty values, so a run never sends a real spend alert. It sets `SCREENSHOT_EXTRACTOR=fake` before Next loads `.env.local`. It sets `SITE_URL` to the run's address and empties `RESEND_API_KEY` and `EMAIL_FROM`, so every email goes to the fake sender, which writes it to `app.log`. A check follows an email link by reading it from `app.log`. It does not edit local environment files. DrillMap signs in with Google or with an email-verified password. This baseline has no Google client. A password Account signs in through the Login form; every other student and Admin signs in with a session cookie from `local.mjs session`. The cookie carries the session version and sign-in time that the current-Account check requires. Real Google sign-in and its refusals are outside this baseline; the owner checks them on the copy. Screenshot upload uses the fake extractor and makes no Anthropic call: any image in an analytics drop zone returns fixed LR rows or fixed RC passage rows, by drop zone. Practice-test sections read only the four `src/lib/practiceTestFixtures/pt158-s*.png` fixtures; any other image is refused as not a Review page. Each Account can read 10 screenshots per Chicago day, so a retried upload can reach that limit.

Add `--production` after the run directory to check a production build: `launch "$VERIFY_RUN_DIR" --production`. The helper runs `next build`, logging to `build.log`, then `next start` on the same address. It needs no dev lock, and a source change needs `restart`, which builds again, because a build does not hot reload. Readiness and Doctor are the same. Use it for CSP and response header checks. React allows `eval` in development only, so only a production build shows the CSP that the real site sends. Set `CSP_MODE=enforce` in the launch shell to enforce the CSP instead of only reporting it. `drive` records every console message that names the Content Security Policy as a CSP violation, in report-only and enforced mode, and fails the drive when it finds one. It ignores violations from the Next devtools overlay chunk, which only dev runs load and which inserts styles without the nonce, and still fails on a violation from any other source.

The fixed app port prevents two helper runs at once. Two Next dev servers cannot share `.next/dev` in one checkout. The helper refuses an occupied port or a live owner of the Next dev lock. Next handles stale locks itself. Use a separate checkout to run alongside another dev server. A second browser tab shares cookies, so it is not a separate signed-in profile. Do not drive the user's signed-in tab or shared local database.

Teardown is `Ctrl+C` in the launch or restart terminal, or the cleanup command below. Run cleanup after a failed attempt before starting a new run.

## Doctor

Run this read-only check before driving, and whenever navigation, authentication, or persistence looks wrong:

```bash
./.agents/skills/verify/scripts/local.mjs doctor "$VERIFY_RUN_DIR"
```

Require exit code 0 and `healthy: true`. It checks the recorded supervisor, port ownership, the Git revision, the installed Next version, the login response, and the migrated Postgres tables. It performs no database writes. Do not drive another process that happens to answer on port 3100. Uncommitted source changes use normal Next hot reload. Save the command output as `doctor.json` in the run directory.

A new commit, such as a review fix, makes Doctor fail with `HEAD changed from <old> to <new>`, and every command that runs Doctor fails the same way. Restart the run in place instead of launching a new one:

```bash
./.agents/skills/verify/scripts/local.mjs restart "$VERIFY_RUN_DIR"
```

Run it the way you ran `launch`, in a terminal session that stays open, and wait for the `Ready:` line. It stops the old app, keeps the run directory, its database with every seeded fixture Account and record, and its `scratch` folder with the session secret, and applies any new migrations. It then starts the app on the current commit, in production mode again if launch used `--production`. Session cookies from `local.mjs session` stay valid. The old launch terminal exits. Run Doctor again before driving. When the restart fails, for example because the new commit does not build, it stops the app but keeps the database and `scratch`; fix the cause and run `restart` again, or run cleanup. `restart` refuses a run that cleanup already stopped, because its database is gone; launch a new run then.

## Drive

Use the browser tools supplied by the current harness. In T3 Code, use `preview_status` first. If unavailable, call `preview_open`, then `preview_navigate` with `url: "http://127.0.0.1:3100"`. Keep this host consistent with the helper. An environment-port target can resolve to `localhost`, which has a different browser cookie scope. Read a new screen with `preview_snapshot` and `includeImage: false`. Take an image only for an evidence screenshot. After an action with a known result, confirm it with `preview_wait_for` on the expected text or URL. Read a few values with a short read-only `preview_evaluate`. Take a new snapshot only when you need locators that you do not have. Use snapshot locators with `preview_click`, `preview_type` with `clear: true`, `preview_press`, and `preview_wait_for`. Keep the returned tab ID when it remains valid. If a tool says the tab is missing, inspect status and reopen before retrying. If a tool reports that no preview automation host is available, the T3 host has dropped. Run Doctor, call `preview_status` until it is available, and then read the page state. The tab can reload when the host reconnects, and a reload loses unsaved form steps. A click that starts a page change, such as `Log out`, can report a failed or interrupted click while the action still runs. Send the next action only after a wait, and read the URL before you retry. Do not switch browser systems just because an initial preview is closed.

Return only the status, needed locators, relevant values or error, and artifact paths from browser calls. Save full snapshots and evidence to the run directory without printing them into the conversation. Inspect full artifacts when diagnosing a failure. Stop a dependent action sequence when an action fails; inspect the failed state before continuing. These output rules also apply in other harnesses.

In another harness, use its browser automation with equivalent role selectors. Load its tool documentation first. Never assume T3 tool names exist there. The feature recipes use `click(locator)`, `type(locator, text)`, `press(key)`, and `wait(text)` as shorthand for those browser operations. They are not shell commands.

For native selects in T3, click the named combobox, press `Escape` to close its native popup, type the option prefix with `preview_press`, then press `Tab` to commit. Native popup keyboard handling can differ from the page keyboard. Avoid `Enter`, which can submit the enclosing form. Use a label-scoped selector when the accessible name includes hint text. Use read-only DOM inspection to confirm the selected value. For Playwright, use `locator.selectOption` or `getByLabel(...).selectOption` for the native control. Do not assign DOM values, dispatch synthetic change events, call server actions directly, or set React state as a substitute for the user path.

Use Playwright instead of T3 when a check chooses a file, such as the weekly upload, or when T3 tools are absent, or when `preview_open` reports unsupported or unavailable automation. Playwright launches an isolated Chromium context. It never connects to the user's browser. See [Playwright library setup](https://playwright.dev/docs/library) for runtime and browser installation.

```bash
mkdir -p "$VERIFY_RUN_DIR/scratch/tools"
npm install --prefix "$VERIFY_RUN_DIR/scratch/tools" --no-save --no-package-lock playwright
node "$VERIFY_RUN_DIR/scratch/tools/node_modules/playwright/cli.js" install chromium
./.agents/skills/verify/scripts/smoke.mjs "$VERIFY_RUN_DIR"
```

An existing Playwright installation can replace that install. Set `VERIFY_PLAYWRIGHT_MODULE` to its absolute `index.mjs` path. Browser downloads use Playwright's shared cache; do not delete that cache during cleanup.

`smoke.mjs` is the baseline: the Login and Signup states, a password signup that follows the logged verification link to the first password sign-in, an Account lifecycle, and the onboarding and settings recipes. Its onboarding ends at the Week reveal: `Go to This week` lands on the weekly upload in the no-card free week, which the profile save started (one `free_weeks` row, no billing record). Its Account deletion happens in that free week, with no Stripe step. Require an empty disposable database and exit code 0. Its evidence is in `$VERIFY_RUN_DIR/smoke/`, and its untested paths are in its last output line. Run cleanup even if smoke fails.

For any other Playwright check, write a short script directly in the run directory, such as `"$VERIFY_RUN_DIR/walk.mjs"`, that calls `drive` from [scripts/browser.mjs](scripts/browser.mjs). Do not write browser setup yourself. Write only the user steps:

```js
import { drive } from "<repo>/.agents/skills/verify/scripts/browser.mjs";
await drive(process.argv[2], "weekly-upload", async ({ page, goto, signInAs, heading, capture, records, log }) => {
  await signInAs("amy@example.test");
  await goto("/dashboard/upload");
  log("Choose the Logical Reasoning screenshot");
  await page.getByLabel("Logical Reasoning screenshot file").setInputFiles("<file>");
  await capture("after-upload");
  records("records-after");
});
```

Wait for a page title with `heading(text)` or `getByRole("heading", ...)`, not `getByText`: Next's hidden route announcer repeats the title, so a text wait fails Playwright's strict mode. After `goto`, call `page.waitForLoadState("networkidle")` before clicking a client control such as a reset button; a click before hydration does nothing. The `Screenshots` and `Type them` switch hides each radio input inside its label, so `getByRole("radio").click()` times out while the label takes the click. Click the label instead: `page.locator("label").filter({ has: page.getByRole("radio", { name: "Type them" }) }).click()`. Run it with `node <script> "$VERIFY_RUN_DIR"`. Keep scripts out of `scratch/`: cleanup deletes that folder, but keeps the rest of the run directory, so a script there survives a restart and cleanup and can be rerun on the reviewed commit. `drive` runs Doctor, opens a signed-out browser, and records a video and a Playwright trace. It saves every page error, console error, and failed request, plus new server errors from `app.log`. `capture(name)` saves `<name>.png`, a full-page screenshot, and `<name>.aria.txt`, the page's accessibility snapshot. It takes the screenshot from the top of the page, so the sticky header shows once, at the top, and then it scrolls back to where the step left the page. When a step throws, it saves `failure-<session>.png` and `.aria.txt` the same way. An uncaught page error fails the drive. Everything goes to `$VERIFY_RUN_DIR/<name>/`; read `result.json` there first when a drive fails. When an earlier drive in the run already used that name, `drive` saves to `<name>-2`, then `<name>-3`, and so on, and names the folder it chose in its output's `out`. The steps get `page`, `context`, `url`, `log`, `goto`, `signInAs(email, ...sessionOptions)`, `heading`, `capture`, `records` (runs `inspect`), `local` (runs any `local.mjs` command), and `newSession(label)` for a second signed-in browser with the same tools. Prefetches that the browser cancels during navigation are not failures and are not recorded.

`drive` hides scrollbars by default, as Playwright's headless Chromium does, so the page takes the full viewport width. Pass `{ showScrollbars: true }` as a fourth argument, `drive(dir, name, steps, { showScrollbars: true })`, when a check depends on scrollbar width: a layout that must not shift when the page's scrollbar appears or goes away, such as opening a Dialog on a page that scrolls. With it, a page that scrolls has a 15-pixel scrollbar, so `window.innerWidth - document.documentElement.clientWidth` is 15. That width was measured in Linux headless Chromium; Chromium on another platform may report a different width, so read the width before you compare against it. Keep the default for other checks, so their screenshots stay comparable with earlier runs.

### Refactor: same output

A refactor must leave pages the same. Commit the change, seed what the pages need, then run:

```bash
./.agents/skills/verify/scripts/local.mjs compare "$VERIFY_RUN_DIR" --as amy@example.test /progress "/progress?week=2026-11-16" /dashboard
```

For each path it saves the main region's accessibility tree and a screen-sized screenshot three times: on HEAD, on `git merge-base HEAD origin/main`, and on HEAD again. For the middle pass it puts the base version of every file the branch changed back in the working tree, except `.agents/`, and lets Next dev reload; it then restores HEAD's files, also after a failure or `Ctrl+C`. Each page's `result` is `same`, `differs` (with a unified `diff` file), or `unstable` when the two HEAD passes differ. `differs` lists every page that is not `same`. Leave out `--as` for signed-out pages. It needs a dev run, and it refuses uncommitted changes to the changed files and a branch that changes migrations or packages. It prints `drive`'s one-line summary, then the report. Its evidence is in the report's `out` folder, `$VERIFY_RUN_DIR/compare/` for the run's first compare: `head/`, `base/`, `head-again/`, and `compare.json`.

The shortest interactive first proof is [sign-up and Account](features/sign-up-account.md). It needs no paid service. It seeds one Account with `--not-onboarded`. For scheduling and Progress, seed an Account as described below, then confirm a weekly upload as [This week](features/weekly-schedule.md) says.

### Fixture Accounts

Seed each fixture Account with one command. The Account is onboarded with the feature map's baseline answers. An onboarded student also gets a paid Weekly plan: no Stripe runs locally, so a fake Stripe holds the subscription and the webhook's own save writes the billing record. The seed's profile save also starts a free week, which the paid plan outranks. For a retrying, unpaid, cancelled, or ended plan, use the `plan` changes in [Billing states](features/billing.md). A student onboarded through the UI starts a no-card free week when the profile saves, unless the email already used one: then Plan choice is the last onboarding step, with `Your plan starts today.` `local.mjs plan "$VERIFY_RUN_DIR" <email> <change>` stands in for the clock and for Stripe: `start` starts an unused no-card free week, as the next student page visit does for a student with a profile and no plan; `end-free-week` moves that free week's end to now, so the student is lapsed with the reason free week ended and the weekly upload shows Plan choice; `pay` finishes a Weekly Checkout that charges at once in the fake Stripe and saves the paid plan with the webhook's own save; `end` removes the billing record, as if Stripe ended the plan. For these four the output's `plan` is `free week`, `free week ended`, `paid`, or `ended`. Add `--not-onboarded` for an Account with no Student, as a first Google sign-in leaves it:

```bash
./.agents/skills/verify/scripts/local.mjs seed "$VERIFY_RUN_DIR" student amy@example.test
./.agents/skills/verify/scripts/local.mjs seed "$VERIFY_RUN_DIR" admin verify-admin@example.test
```

The command prints the email, the role, the Account ID, and whether it is onboarded. Every fixture gets a made-up Google ID and no password. Sign in as an Admin with `local.mjs session "$VERIFY_RUN_DIR" verify-admin@example.test`. It prints a session cookie `name`, `value`, and `url`. Set that cookie in the browser, then open `/admin`. In T3, sign out first and wait for the public landing page. Then set it with `preview_evaluate` and `document.cookie = "<name>=<value>; path=/; SameSite=Lax"`. A signed-in student's HttpOnly session cookie blocks that overwrite. The cookie is signed with this run's secret and expires in one hour. The first protected request re-signs it with the 14-day idle limit. The same command mints student sessions, for example a second browser's session in [Account sessions](features/account-sessions.md). Add `--signed-in-minutes-ago <minutes>` to backdate the sign-in time, for example to reach the Account deletion sign-in step. Seeding uses the app's own Account and student save functions against this run's database. A seeded Account is fixture setup and proves no user feature. When the change touches onboarding, seed with `--not-onboarded` and enter the answers through the UI.

For a week without an upload, run `local.mjs seed "$VERIFY_RUN_DIR" week amy@example.test`. For past weeks, first confirm one weekly upload as the student, as [This week](features/weekly-schedule.md) says. Then seed the history:

```bash
./.agents/skills/verify/scripts/local.mjs seed "$VERIFY_RUN_DIR" history amy@example.test --past-weeks 2
```

`--past-weeks <1-12>` copies the student's newest weekly schedule that has started, never next week's, to each earlier Monday, with activity check-ins: the first third of its activities, rounded up, are done and the rest are not. The command prints each copied week's Monday with its `done` and `activities` counts. It writes nothing when a copy's Monday already has a weekly schedule. This is fixture setup, not proof of a user feature.

### Test clock

Students read the real clock; only an Admin's student side has a Simulated date. To put a student on another day, such as the free week's last weekend, shift every Node process of the run with [scripts/clock.cjs](scripts/clock.cjs). Set it in the shell before `launch` or `restart`, and keep the same shell for `seed`, `plan`, `session`, and `drive`:

```bash
export NODE_OPTIONS="--require $PWD/.agents/skills/verify/scripts/clock.cjs"
export VERIFY_CLOCK_OFFSET_MS=$(( $(date -d 2026-12-12T16:00:00Z +%s%3N) - $(date +%s%3N) ))
```

That `date -d` is GNU. On macOS, use the BSD form, which has no milliseconds:

```bash
export VERIFY_CLOCK_OFFSET_MS=$(( ($(date -j -u -f %Y-%m-%dT%H:%M:%SZ 2026-12-12T16:00:00Z +%s) - $(date +%s)) * 1000 ))
```

To move the clock, set a new offset and run `restart`; the database and fixtures stay. In a `drive` script, call `await context.clock.install({ time: Date.now() })` first, so the browser's clock matches the server's: the weekly upload refuses a screenshot read stamped days before the server's time. Postgres `now()` stays real, so `plan <email> end-free-week` ends the free week at the real time, and the per-day limits below count real days. A session minted at one clock expires an hour later on that clock; mint a new one after a restart.

Each Account can save analytics 5 times per America/Chicago day on the real clock. An onboarding Confirm snapshot and each weekly upload count once. Simulated date and Start over do not give saves back. Plan a run's approvals per Account, and seed a fresh Account when one runs out. The count is the `analyticsSnapshotSave` row in `action_counters`.

Password signups have a limit too: 10 an hour from one IP address, counted in the `signupFromIpAddress` row in `action_counters`. A verification link resend counts as a signup. Every local signup comes from the same IP address, so the 11th signup or resend in an hour sends no email, and `app.log` gets no `Fake email to <email>` entry. The page still says a link was sent: Signup still shows `Check your email`. Before a run's 11th signup or resend in an hour, reset the count; each reset allows 10 more:

```bash
./.agents/skills/verify/scripts/local.mjs reset-signup-limit "$VERIFY_RUN_DIR"
```

It deletes only this run's `signupFromIpAddress` rows and prints how many it cleared. In a `drive` script, call `local("reset-signup-limit")`. It leaves the per-email limits alone: 3 signups an hour and 5 a day for one email, so use a new email for each student.

## Evidence

All proof survives at `.verification/evidence/<run-name>/`, ignored by Git. Save evidence while the disposable database is running:

```bash
./.agents/skills/verify/scripts/local.mjs doctor "$VERIFY_RUN_DIR" > "$VERIFY_RUN_DIR/doctor.json"
./.agents/skills/verify/scripts/local.mjs inspect "$VERIFY_RUN_DIR" > "$VERIFY_RUN_DIR/records-after.json"
```

`inspect` checks Doctor first, then reads Accounts, students, billing records, Analytics snapshots, practice-test results, Weekly schedules, Activity check-ins, and action counters from this run's Postgres database. Evidence uses the SQL table and column names. It never reads password hashes. Capture `records-before.json` before a mutation when proving absence, immutability, or deletion. Compare the affected IDs and values. Do not equate a success notice with persistence.

For a browser proof, save a before snapshot, the actions and their locators, an after snapshot, and screenshots with DrillMap visible. In T3, start `preview_recording_start` before the action and call `preview_recording_stop` afterward. Copy the returned recording file into the run directory. Use `preview_snapshot` with `save: true` for each screenshot and copy its returned `screenshotPath` there. Save text snapshots separately with `includeImage: false`. Tool-result images alone are not files. Use a read-only `preview_evaluate` to inspect DOM values or browser state when needed.

For PR pictures, attach screen-sized shots of the changed screens, not full-page ones. A full-page shot draws fixed bars, such as the header and bottom actions, over the form. `capture` takes full-page shots, so take PR shots with `page.screenshot({ path })` after scrolling the change into view, or with `preview_snapshot` in T3. Attach them with `gh pr create --attach ./shot.png` or `gh pr edit <n> --attach ./shot.png`. A PR that changes a screen file without a picture fails the visual evidence check; see `docs/agents/issue-tracker.md`.

Write `result.md` with the feature, entry point, preconditions, exact actions, expected result, observed result, and artifact paths. Include failed actions and skipped paths. Exercise the real user path. Capture the action and its result. Confirm saved changes by reopening the page and reading database records. Weekly schedule documents must remain unchanged when activity check-ins or study settings change. Check relevant side effects alongside the screen. Use mocks only at an existing production service boundary. The scheduling recipe uses the weekly upload with the fake screenshot extractor and a real local database. It does not prove real screenshot reading or Google sign-in. If another run uses a dry-run or test mode, observe its actual network, file, and database effects before claiming it skips them.

The helper also retains `app.log`, `database.log`, `instance.json`, and `cleanup.json`. Capture new browser errors from snapshot diagnostics. Read new server errors with `local.mjs logs "$VERIFY_RUN_DIR"`. It prints each error with its detail lines and the log's byte length as `to`; pass that as `--from <byte>` next time to see only newer errors. A Server Action or Route Handler that throws logs one line, `Unexpected failure on <route> (<code>): <error type>`, without the message; its code matches the `Error code` the page shows. `capture` waits up to 10 seconds for React to hydrate the page's text fields before Playwright styles them with `caret-color: transparent` to hide the text cursor; a page whose fields never hydrate keeps its cursor in the shot. So a hydration mismatch in a `drive` is a real finding, unless your own `page.screenshot` ran before hydration and the only difference is `caret-color: transparent`. A Turbopack `FATAL` error is a dev-server failure, not a product bug. Restart the run before you trust a check that failed after it; if the error ended the dev server, the database is already dropped, so launch a new run instead of `restart`. A session cookie left from an earlier run logs `JWTSessionError` with `no matching decryption secret`. The app treats that browser as signed out, so this error is expected on the first page load. Auth.js logs `[auth][error] CredentialsSignin` for each refused password sign-in, so a check of wrong passwords or the login pause, including `smoke.mjs`, expects one per refused attempt. Do not commit screenshots, cookies, session tokens, or environment values.

## Cleanup

Stop a browser recording before teardown. Navigate the dedicated verification tab to `about:blank` or close it using the harness's own tab command. T3 refuses `about:blank` and has no tab close command; leave its dedicated tab on the stopped app. Do not close a user tab.

```bash
./.agents/skills/verify/scripts/local.mjs cleanup "$VERIFY_RUN_DIR"
test -f "$VERIFY_RUN_DIR/result.md"
test -f "$VERIFY_RUN_DIR/cleanup.json"
test ! -d "$VERIFY_RUN_DIR/scratch"
```

Require `Cleanup complete` or `Already stopped`. Confirm the app port is free with `lsof -nP -iTCP:3100 -sTCP:LISTEN`. No output is the expected result. Confirm the screenshot, recording, snapshots, and stored-record evidence still exist. The supervisor stops only the child process groups it started and removes only this run's scratch folder and random Postgres database. It never kills by process name. It retains evidence and leaves `.env.local`, the user's database, and the Next cache alone. Never run `reset:dev-data` against the user's database as verification cleanup.

If launch fails before it creates `instance.json`, it started no app process or has already run its failure cleanup. Inspect the error and logs. If the supervisor no longer matches the recorded command, cleanup refuses to signal that PID. Identify the recorded children from their log paths and process ownership before any manual recovery.

## Helpers

The executable [scripts/local.mjs](scripts/local.mjs) supports eleven commands, all shown above: `launch`, `doctor`, `restart`, `seed`, `session`, `plan`, `compare`, `inspect`, `reset-signup-limit`, `logs`, and `cleanup`. Each requires a run directory below `.verification/evidence/`. `launch` needs a new directory; only `restart` relaunches an existing run. `local.mjs --help` lists the commands, and `local.mjs <command> --help` shows one command's arguments and an example; neither needs `DATABASE_URL`. Its process and database operations target only the local verification instance. The executable [scripts/smoke.mjs](scripts/smoke.mjs) runs the browser baseline with the invocation shown in Drive. [scripts/browser.mjs](scripts/browser.mjs) exports `drive`, which `smoke.mjs` and every other Playwright check use. Run the helpers from the repository root.

Use `/maintain-verification-skill` when app changes make these recipes or the feature map stale.
