# DrillMap launch checklist

Release gate for [issue 73](https://github.com/Jahazel/lsat-scheduler/issues/73), under [issue 69](https://github.com/Jahazel/lsat-scheduler/issues/69). Drafted October 1, 2026, America/Chicago, against checkout `5b01ac4`.

**Status: draft.** Only some [J. Payments](#j-payments) checks pass, on `59f1003`. Every other check is not tested yet. DrillMap is not ready to launch. This file does not deploy anything or approve a launch.

The evidence comes from issue 70 (app code), issue 71 (provider settings), and [issue 72](issue-72-decisions.md) (the required protections). Finding IDs such as F01 refer to issue 70.

## Words in this file

- **Launch** means "start to promote DrillMap to the public." Signup is already open. Launch is not the day signup opens.
- **Launch checklist** is this file. It lists one or more checks for each required protection.
- **Check** is one test with a clear pass or fail result.
- **Copy of the site** (staging) is a second deployment with its own database, own Anthropic key, and own sign-in settings. Tests on it never touch real students' data.
- **Release** means "make one exact version of the code live on the real site."
- **Ready** means "one exact version passed every check." See [Ready and go](#ready-and-go).
- **Go** means "the owner approves the launch of that version."
- **Risky change** means a change that touches sign-in or accounts, student data, admin powers, uploads, or money.

## Rules

1. Every check must pass on the exact version you launch.
2. "We do not know" counts as a failure. An unverified setting does not pass.
3. The owner can accept a known risk. The acceptance must be written in [Accepted risks](#accepted-risks). It must name the risk, the reason, the protection used instead, and an end date. No risk is accepted in advance.
4. "Ready" and "go" are two separate steps. Ready does not launch anything.
5. Full checks run on the copy of the site. A short test then runs on the real site with test accounts.
6. New code goes live only when the owner releases it. Pushes to `main` do not go live automatically.
7. A risky change adds or updates its checks here. It goes live only after those checks pass.
8. Payments need a new security review before work starts. The review is done: its checks are in [J. Payments](#j-payments). The owner approved them on November 9, 2026.

## Until launch

Signup stays open. The owner does not promote DrillMap. The risk is small because few people know the site. These limits hold spending down until launch:

| Setting | Required value | Status |
| --- | --- | --- |
| Anthropic auto-reload | Off | Observed off on October 1, 2026; owner reconfirmed off on 2026-10-08 |
| Anthropic credit balance | Under $10; add no credit | $4.68 observed on October 1, 2026; owner reconfirmed under $10 on 2026-10-08 |
| Anthropic monthly spend limit | $20 (was $500) | Set to $20 on October 1, 2026; owner reconfirmed $20 on 2026-10-08 |
| Anthropic spend emails | At $5 and at $8 | Added on October 1, 2026 (Billing > Add notifications); owner reconfirmed both on 2026-10-08 |

Only screenshot extraction uses this Anthropic organization, so the $20 limit affects nothing else.

On October 16, 2026, Stage 2 verification used main revision `74197aa` on a
disposable local Postgres database. The integration branch had already merged
through PR #125, and GitHub Checks passed on the tested revision. The browser
run and remaining checks are recorded in
the issue #109 evidence. This is foundation evidence
only. Every launch checklist check stays `Not tested`, and the no-promotion
rule remains in force.

On October 16, 2026, the owner ran the Stage 2 database foundation check on the
separate Neon copy project. It passed at 13:44:00 UTC through the limited app
role. The check proved encrypted access with certificate and host-name checks,
app reads and writes, role restrictions, Weekly schedule immutability, database
rules, Account deletion, and rollback of throwaway records. See
the issue #108 evidence. This is foundation evidence
only. Every launch checklist check stays `Not tested`, and the no-promotion rule
remains in force.

On October 21, 2026, the real site moved to Neon production on commit `315fad4`
(#146). Admin 1 works through Google only. Admin 2 is open in #216. The Atlas
project was deleted on October 22, 2026 UTC (#147). The copy checks ran on the
earlier candidate `4170ab8`, not on `315fad4`. The stale-backup alert has not run;
the owner moved it to Stage 7 on October 22, 2026 (#148).
The [Stage 3 evidence](issue-148-stage3-evidence.md#launch-checklist-effect) lists
the partial evidence for B2, B9, H1 to H4, H6, and I1 to I3, and what each row
still needs. Every launch checklist check stays `Not tested`, and the no-promotion
rule remains in force.

On October 6, 2026, the owner confirmed that the computer and the real site used the same database and the same admin password. A local test or script could change or delete real students' records, and no backup existed. The owner completed the separate local setup on October 8, 2026 ([issue #84](https://github.com/Jahazel/lsat-scheduler/issues/84)). The owner also confirmed the real-site credential replacement on October 8, 2026 ([issue #85](https://github.com/Jahazel/lsat-scheduler/issues/85)). The final separation, real-site, and local validation checks completed on October 8, 2026 ([issue #86](https://github.com/Jahazel/lsat-scheduler/issues/86)). The owner approved provider-action records instead of the three unavailable direct refusal tests for Stage 1 only. The second Auth.js secret replacement refused the preserved sign-in session. The pause on normal local writes ended on October 8, 2026 after local validation passed. See Stage 1 evidence (issue #86). The no-promotion rule remains in force; the full environment-separation and credential replacement drill checks remain Not tested. This work comes before other launch work ([infrastructure rules](issue-77-decisions.md) 18 to 20):

| Step | Required result | Status |
| --- | --- | --- |
| Local scripts and tests that save data | None run until the separation is done | Pause ended on 2026-10-08 after issue #86 validation passed under the owner-approved evidence exception. Normal local work may resume only against the separate local database. |
| Separate database for your computer | `.env.local` holds only local values. `.env.vercel.local` is deleted. | Done on 2026-10-08. Owner ran issue #84 setup. MongoDB listens only on loopback; local credentials are new; both Google redirect settings rechecked. |
| Replace the four real-site credentials | New database password, Anthropic key, Auth.js secret, and Google client secret. The old ones are refused. | Replaced on 2026-10-08 in issue #85. Issue #86 records owner-approved provider-action evidence for the three unavailable direct refusal tests. AUTH_SECRET was replaced a second time on 2026-10-08; the preserved session was refused and fresh sign-in worked. See replacement evidence (issue #85) and final validation (issue #86). |

## The checks

Each row needs a policy before its exact limits can be written. The policy ticket column names where that decision happens. The "Kind" column says how the check runs:

- **Auto**: a code test that GitHub runs after every push.
- **Copy**: a manual or scripted test on the copy of the site.
- **Real**: a short test on the real site with test accounts.
- **Settings**: a person reads a provider setting and records the date.

### A. Student data and admin powers

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| A1 | Use student A, student B, an admin, and no session on every protected page, API, and action. A foreign ID returns no foreign data and changes no foreign record. | Auto, Copy | F10 | None needed | Not tested |
| A2 | A submitted owner, role, or operator field cannot change who owns a record or who has power. | Auto | F10 | None needed | Not tested |
| A3 | An admin can view a student's weekly schedule. The view creates no weekly schedule and writes nothing. | Auto, Copy | ADR 0003, domain model | None needed | Not tested |
| A4 | Admin test actions, such as a simulated date or a sample analytics snapshot, change only the admin's own student side. | Auto | Domain model | None needed | Not tested |
| A5 | Student A opens this week, progress, settings, and the Account page, then signs out. Student B signs in on the same browser. The back button, a reload, and each of student A's addresses show none of student A's data, from the browser or the CDN. | Real | F13 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |

### B. Sign-in and accounts

On October 22, 2026, the owner chose Google sign-in only until DrillMap has its own domain ([ADR 0005](../adr/0005-google-sign-in-only-until-drillmap-has-a-domain.md)). Password sign-in came back in [issue 230](https://github.com/Jahazel/lsat-scheduler/issues/230), which replaced ADR 0005. On October 27, 2026, the owner ran the password rows on the copy with real email; see the [issue 289 evidence](issue-289-copy-run-evidence.md). Rows B3 to B7, B10, and C1 apply in full.

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| B1 | Keep a session in two browsers. Then demote, disable, delete, reset the password, change the password, or press "Sign out of all devices." The next protected request in the other browser is refused, including admin pages, onboarding, and extraction. No paid call starts and no record is recreated. A disabled account cannot sign in. Student sessions end after 14 days without use and 30 days after sign-in. Admin sessions end 24 hours after sign-in. | Auto, Copy | F01, F02 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B2 | A known Google ID opens its account after the Google email changes, and the DrillMap email stays the same. A new Google ID with the email of a Google account is refused. A Google profile whose `email_verified` is not `true` is refused. | Auto, Copy | F03 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B3 | A password signup with someone else's email makes a pending account that cannot sign in. The real owner gets the email back through Google sign-in or a newer signup. The signup screen is the same for all four signup cases. A pending account is deleted after 7 days. | Copy | F03 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B4 | A Google sign-in with the email of a verified password account is refused and starts no session. A password signup with the email of a Google account makes no account. No account has both a password and a Google ID. | Auto, Copy | F03 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B5 | Signup, login, reset, and change refuse passwords over 72 UTF-8 bytes. A multibyte password of exactly 72 bytes works. Two passwords with the same first 72 bytes cannot both work. | Auto | F04 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B6 | Signup, reset, and change refuse a password on the common list, the person's own email, and "drillmap". | Auto | F04 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B7 | The reset screen is the same for an unknown email, a password account, and a Google account. A reset link works once, expires after 30 minutes, and stops working when a newer link is requested. The database holds only token hashes. A reset signs out all devices. Login gives the same message, with the same hash work, for a wrong email and a wrong password. | Copy | F04 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B8 | On synthetic data shaped like the real data, the migration rules hold. No role changes. No email becomes verified without a link, a reset, or a verified Google sign-in. Every session from before the release is refused. | Copy | F03 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B9 | An admin password sign-in is refused, even when a password hash exists. Admin accounts have no password after migration. Both admins have Google 2-Step Verification on, with the date recorded. | Copy, Settings | Issue 72 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| B10 | Account deletion and password change are refused when the last sign-in is more than 10 minutes old. They work after a new sign-in. A password change also works with the current password. | Auto, Copy | F02 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |

### C. Abuse limits and spending

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| C1 | At each limit, request N+1 gets HTTP 429 with `Retry-After` before any bcrypt, email, write, or paid call. A refused form action (onboarding, weekly upload) instead shows the message on the form and writes nothing, because a form action cannot set a status code (owner, 2026-10-24, [#249](https://github.com/Jahazel/lsat-scheduler/issues/249)). Signup: the 4th email in 1 hour and the 6th in 1 day for one email, and the 11th signup in 1 hour for one IP address. The signup screen does not change. Login: the 11th failure in 15 minutes for one email, known or unknown, and the 51st in 1 hour for one IP address. The message is the same for every email. Reset: the 4th in 1 hour for one email, and the 11th for one IP address. Analytics snapshot saves: the 6th in 1 day for one student. Each limit works again after its window ends. A simulated date does not change any limit. No lead capture limit is tested: no page had used the lead form since commit `96ca5d2`, and the owner removed the form and its limit on [#303](https://github.com/Jahazel/lsat-scheduler/issues/303) (2026-10-27). | Auto, Copy | F05, F09 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |
| C2 | Send N+5 requests at the same time for each limit in C1 and C3, across at least two server instances. Exactly N succeed. One student's second extraction at the same time is refused. A 6th extraction at the same time on the site is refused. A place held by a stopped extraction is free after 2 minutes. | Copy | F05 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |
| C3 | The 11th extraction in 1 day and the 41st in 1 month for one student, including an admin, are refused. No Anthropic call starts. | Auto, Copy | F05 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |
| C4 | Before the call, each analytics extraction counts $0.02 and each practice-test section extraction counts $0.03. A reply changes the count to the real cost. A timeout or error keeps the count. With the total at the limit minus $0.01, the next extraction of either type is refused and no call starts. When the total reaches 80% of the limit, the owner gets one warning that month. The SDK makes no retry. The timeout is 30 seconds. Admin and failed extractions count. The total goes back to $0 at midnight on the 1st, America/Chicago. A changed limit works on the next extraction, with no new release. Run on the copy of the site with real calls in the $5 workspace. | Copy (real calls, $5 workspace) | Issue 72 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |
| C5 | With the emergency switch on, no new Anthropic call starts on the next extraction, and the student sees "Scanning is off right now. Enter your analytics by hand." Hand-typed analytics snapshots, this week, and progress still work. A student in a practice-test week confirms the weekly upload without the practice-test result, and the next weekly schedule has no "missed type goes first" for that week. The emergency guide lists the commands for the switch and the limit. | Copy, Real | Issue 72 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |
| C6 | With extraction on, off, and at its limit, a student types analytics by hand, approves them, and gets a weekly schedule. The analytics snapshot has source `manual_entry`. Every source refuses unknown type names, accuracy outside 0 to 1, a top-priority type that is not a Stimulus Logic type, and two rows for one type. A student cannot save `admin_sample`. | Auto, Copy | Issue 72, F09 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |

### D. Screenshots and model output

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | An anonymous or deleted account causes zero extraction calls. The handler checks the session itself. | Auto | F06 | None needed | Not tested |
| D2 | The server refuses a file whose first bytes are not PNG, JPEG, or WebP, whatever type the browser sends. It refuses GIF, a broken image, a file over 4 MB, a request over 4.5 MB, a side over 8,000 px, more than 25 megapixels, and an animated PNG or WebP. Each refusal happens before an Anthropic call. A request over 4.5 MB, or without a length, is refused before the server reads the whole request; the file checks run after that bounded read (owner, 2026-10-24, [#248](https://github.com/Jahazel/lsat-scheduler/issues/248)). A broken image is a cut-off or badly built file; corrupt picture data in a well-built file is left to Anthropic's decoder, and the student sees "Couldn't read that screenshot." A file at each limit is accepted. The browser shrinks a large screenshot until its longer side is at most 1,568 px. | Auto | F07 | Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)); [Abuse rules](issue-75-decisions.md) | Not tested |
| D3 | The app refuses a wrong tool, unknown labels, too many rows, bad true/false values, and numbers out of range. Nothing usable returns and no analytics snapshot saves. | Auto | F08 | None needed | Not tested |
| D4 | Onboarding works for an existing account with no student record. | Auto | Issue 72 | None needed | Not tested |

### E. Browser protections and private responses

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| E1 | Send each request that changes data with a foreign `Origin`, with no `Origin`, and with a wrong content type. A wrong or missing `Origin` gets HTTP 403. A wrong content type gets HTTP 415. JSON routes accept only `application/json`, and only extraction accepts `multipart/form-data`. No write, email, or Anthropic call happens, and each refusal is in the security log. A same-site request works. | Copy | F12 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| E2 | Session cookies on the real site are Secure, HttpOnly, and SameSite=Lax. The email verification link, the reset link, and Google sign-in still work. | Real | F13 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| E3 | Every page, Route Handler, and Server Action response that reads a session sends `Cache-Control: private, no-store`. A Server Action reply may send `no-store` without `private`: Next.js writes its own `Cache-Control` on these replies, and `no-store` already stops every cache, shared or private, from keeping them (owner decision, 2026-12-01, [#972](https://github.com/Jahazel/lsat-scheduler/issues/972)). The landing page, legal pages, login, and signup may be cached. | Real | F13 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| E4 | Every page sends an enforced CSP with a new nonce on each request, `'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and `frame-ancestors 'none'`. Every response sends `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=63072000`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Two loads of the same page get different nonces. Google sign-in, onboarding, upload, this week, progress, and the admin pages work with no CSP violations. | Real | F13, issue 71 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |

### F. Deletion, privacy, errors, and logs

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| F1 | Force a failure after the Account is marked "deleting." Every protected request is refused at once. The student retry or the daily job finishes the deletion. No Account, Student, analytics snapshot, weekly schedule, or activity check-in remains. No lead is checked: the owner dropped the `leads` table on 2026-10-28 (owner decision 2 on [issue 348](https://github.com/Jahazel/lsat-scheduler/issues/348)). Exactly one deletion list row exists. A retry never restores access. | Copy | F11 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| F2 | Onboarding survives failures and parallel requests without broken records. | Copy | F11 | None needed | Not tested |
| F3 | The privacy and AI disclosure pages match the approved text and the facts on the release day: data kept, admin access, screenshots sent to Anthropic, Anthropic's 30-day retention, providers, security log, retention periods, deletion, backups, and the privacy contact address. The upload screen shows the screenshot notice. Security log entries older than 90 days and deletion list rows older than 30 days are gone. No lead age is checked: the owner dropped the `leads` table on 2026-10-28 (owner decision 2 on [issue 348](https://github.com/Jahazel/lsat-scheduler/issues/348)). An Account with no sign-in for 2 years gets the warning email and is deleted 30 days later. | Settings | F11, issue 71 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| F4 | Delete a test Account on the copy of the site. Restore a backup from before the deletion. The deletion list runs before the site opens. The Account and its records stay deleted. No lead is checked: the owner dropped the `leads` table on 2026-10-28 (owner decision 2 on [issue 348](https://github.com/Jahazel/lsat-scheduler/issues/348)). No backup is kept longer than 30 days. Check actual ages, including manual snapshots and the latest scheduled snapshot that Neon can retain after its configured expiry. The recovery procedure removes expired copies and unused restore branches. | Copy | Issue 72 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| F5 | A malformed upload, a bad student ID, an Anthropic failure, and a database failure each return "Something went wrong. Try again." with an error code, or a planned message. The security log has an entry with the same code. A search of the security log and the Vercel logs after the test run finds no test password, cookie, token, reset link, screenshot, model output, request body, or full email. | Auto, Copy | F15 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |
| F6 | Each event in rule 27 of the browser and data rules makes one security log entry with the time, event, result, Account ID or email hash, IP address, and route. Entries are deleted after 90 days. | Copy | F15 | Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)); [Browser and data rules](issue-76-decisions.md) | Not tested |

### G. Dependencies and code

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| G1 | Each advisory that Dependabot or `npm audit` reports is fixed, or has a current unreachable note in `docs/security/advisory-notes.md`, within its deadline. Runtime packages: critical in 2 days, high in 7 days, moderate in 30 days, low at the next routine update. Development-only packages: critical and high in 30 days, others at the next routine update. A note names the package, the advisory ID, the reason, and a recheck date no more than 90 days later. GitHub runs `npm audit --omit=dev` after every push, and a critical or high runtime advisory with no fix and no current note stops the release. | Auto, Settings | F16 | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| G2 | Dependabot alerts and Dependabot security updates are on. GitHub Actions runs gitleaks on every push, and the run passes. One gitleaks scan of the full Git history before launch finds no credential, or each found credential was rotated within 1 day. The date and the redacted result are recorded. | Auto, Settings | Issue 71 | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| G3 | GitHub runs the automatic checks after every push. | Settings | Issue 73 | None needed | Not tested |

### H. Provider access and credentials

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| H1 | Two-step sign-in with a passkey or an authenticator app is on for Vercel, GitHub, Neon, Atlas until its project is deleted, the Google account that owns Google Cloud, the Anthropic Console, and the email provider. Google prompt on the owner's own devices is also allowed on a Google account (rule 26). No account allows text-message codes. Every login method on each account needs the second step, or it is removed. The Anthropic Console has no second step of its own, so the mailbox and Google account that can sign in to it must meet this check instead (rule 30 of the infrastructure rules, issue #151). Recovery codes are in the password manager and on one printed copy. The method and the date are recorded for each account. | Settings | Issue 71 | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| H2 | The real site uses a SQL-created Neon app role with only required connection, schema usage, table read/write, and sequence permissions. It has no `neon_superuser` membership. On the copy, attempts to create roles, create or drop a database, change the schema, or access a restricted owner-only table fail. Signup, check-in, analytics upload, and Account deletion still work. The owner-only permanent admin role is used only through the browser SQL editor, and its password is absent from local files and Vercel. Temporary script logins expire within 1 week. After each job they are disabled, their sessions terminated, their privileges removed, and their roles deleted. The app never uses either admin role. | Copy, Settings | Issue 71 | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| H3 | Neon Launch uses its public database endpoint under the owner's October 6, 2026 decision. Each environment has a separate random database password at least 32 characters long. Every connection to Neon uses TLS with certificate checks on. H2 passes. If the database provider or hosting plan changes, the owner decides the rule again. Use a private connection if it becomes available on the chosen plans at no extra cost. | Settings | Issue 71 | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| H4 | Your computer, the copy of the site, and the real site each have their own database, database user, Auth.js secret, and Google client, and their own Anthropic and email keys or none. A comparison of hashes shows no shared value, except the Stripe sandbox secret key, which your computer may share with the copy (J7). No file on your computer holds a real-site credential. Previews of the real project have no credentials. Each database credential on your computer fails to sign in to the real database. A script that deletes or changes data refuses the real database host. The local test Account command refuses all non-local database hosts and `NODE_ENV=production` before connecting or writing. | Auto, Settings | Issue 71, [issue 116 local validation](../issue-116-validation.md) | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| H5 | On the copy of the site, rotate each credential with the emergency guide, including the Stripe secret key (`STRIPE_SECRET_KEY`) and the Stripe message secret (`STRIPE_WEBHOOK_SECRET`). The provider refuses the old credential, and the site works with the new one. No secret is shown, and the date is recorded. The drill runs before launch and then each year. The four real-site credentials that were on your computer were replaced, and the old ones are refused. | Copy, Settings | Issue 71 | Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)); [Infrastructure rules](issue-77-decisions.md) | Not tested |
| H6 | The Google sign-in client has home, privacy, and terms links and no logo. It is published to "In production" with only `openid email profile`. The copy of the site uses a separate client. | Settings | Issue 71 | Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)); [Account rules](issue-74-decisions.md) | Not tested |
| H7 | The copy and the real site each have a SQL-created migration role `drillmap_migrator`. It owns every app object, has no administration attributes or memberships, and cannot create roles or databases. The `migrations-production` environment requires the owner's approval and allows only `main`. The `migrations-copy` environment has no production secret. The workflow refuses a host that does not match its job. A run log shows no connection string, password, host, or data value. | Auto, Copy, Settings | Issue 220 | Release migrations ([#220](https://github.com/Jahazel/lsat-scheduler/issues/220)); [runbook](../runbooks/release-migrations.md) | Not tested |

### I. Recovery and alerts

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| I1 | The real site's Neon project has a daily snapshot schedule, and the newest snapshot is no more than 24 hours old. The history window is at least 1 day. Snapshot retention is 30 days or less. The daily snapshot check filters to the active production branch and alerts the owner when the newest snapshot is older than 24 hours or the check fails. Its separate monitoring account has Viewer access only to production where supported. Otherwise the approved fallback key has Editor access only to that project. The key exists only in production secret settings for the separate scheduled checker, never in browsers, logs, or student-facing app paths. Record its actual scope and permissions model. | Settings | Issue 71 | Database research ([#78](https://github.com/Jahazel/lsat-scheduler/issues/78)); [Database research](issue-78-database-research.md#decision) | Not tested |
| I2 | Restore a snapshot or a past moment into a new Neon branch. It finishes within 48 hours. The record count of each table matches the source at that moment. The deletion list runs before the branch is used. The branch is deleted after the test. | Copy | Issue 71 | Database research ([#78](https://github.com/Jahazel/lsat-scheduler/issues/78)); [Database research](issue-78-database-research.md#decision) | Not tested |
| I3 | Each of the six alerts reaches the owner. | Settings | Issue 71 | None needed | Not tested |
| I4 | The emergency guide exists, and each step was tried once on the copy of the site. | Copy | Issue 71 | None needed | Not tested |

### J. Payments

These checks come from the payment security review that rule 8 asks for ([#682](https://github.com/Jahazel/lsat-scheduler/issues/682)). They follow the payments spec ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)), [ADR 0007](../adr/0007-stripe-is-the-seller-of-record.md), and [ADR 0008](../adr/0008-a-card-starts-the-free-week.md). The words plan, free week, plan choice, first charge, paid period, held weekly schedule, and lapsed have the meanings in `GLOSSARY.md`. The **Stripe message receiver** is the route that takes Stripe's webhooks, the messages that Stripe sends when a plan or payment changes. A **billing record** is the one row per Account that holds the Account's Stripe IDs, plan, Stripe status, and dates.

| ID | Check | Kind | Evidence | Policy ticket | Status |
| --- | --- | --- | --- | --- | --- |
| J1 | The Stripe message receiver checks Stripe's signature on the raw request body before it reads any field. Send it a message with no signature, a wrong signature, a signature made with the other site's secret, a body changed after signing, and a signature more than 5 minutes old. Each gets HTTP 400, changes no billing record, and writes one security log entry. A message signed with the right secret is handled. The receiver is the only route exempt from the `Origin` check (E1) for payments, and the exemption matches its exact path only. | Auto, Copy | Spec #680 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J2 | No card number, expiry date, or security code reaches DrillMap. Students add and change cards only on Stripe Checkout and the Stripe Customer Portal, pages that Stripe hosts. No DrillMap page, form, route, or action has a card field. After a copy run with Stripe test cards, a search of the database, the security log, and the Vercel logs finds no test card number. The billing record holds only Stripe IDs, the plan, the Stripe status, and dates. | Auto, Copy | ADR 0007 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J3 | Only the Stripe message receiver creates or changes a billing record. Account deletion removes the record with the Account. The restore replay in J13 uses the receiver's own update code. A code test finds no other write. The return from Stripe Checkout changes nothing: open the return address with a made-up Checkout session ID and with another student's ID, and the plan status stays the same. A submitted plan, status, date, or Stripe ID in any form or action changes nothing (A2). | Auto, Copy | Spec #680 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J4 | A repeated or reordered message gives the same end state. Send each handled message type twice, in reverse order, and as two copies at the same time. The billing record matches the result of one run in the right order. A message ID that was already handled changes nothing. The receiver saves the subscription's current state as fetched from Stripe, not the state inside the message. Handled message IDs are pruned by the daily cleanup. | Auto, Copy | Spec #680 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J5 | Each plan belongs to exactly one Account, and only that Account can manage it. The server links the Checkout session to the signed-in Account; no request can name another Account. The Checkout action refuses no session, an admin, and a student who already has a plan. Two quick clicks make at most one subscription. The Customer Portal action opens only the signed-in student's own Stripe customer. A message for an unknown Account, a deleted Account, or a Stripe customer that does not match the billing record changes nothing and writes a security log entry. | Auto, Copy | Spec #680, A1 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J6 | An admin cannot be billed. An admin skips plan choice, and the Checkout and Customer Portal actions refuse an admin. A message for an admin Account changes nothing and writes a security log entry. An admin's simulated date never changes a plan status, a free week end, a first charge, or a lapse, for the admin or anyone else. Plan status reads only the real time. When an Account with a plan becomes an admin, the role change cancels its Stripe subscription at once, with no refund, and a test clock shows no later charge (owner, 2026-11-09). | Auto | Spec #680, A4 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11, by code tests; Stripe test clocks cannot run with the app, so the at-once cancel stands in for the test clock ([evidence](issue-695-payments-evidence.md)) |
| J7 | Test and live keys are separate, and each site uses its own. The copy of the site uses only Stripe test mode: test secret key, test message secret, and test price IDs. The real site uses only live mode. Your computer has test-mode keys or none. It may hold the copy's sandbox secret key in `.env.local`; this is the only value your computer may share with the copy. It never holds a live key, with two exceptions, each set in the shell for one run and saved in no file: the read-only price key that J8 uses, and a one-run restore key for a real-site billing resync. The restore key is a restricted key with only Subscriptions: Write and Invoices: Read; the restore runbook creates it for the resync and deletes it right after. A comparison of hashes shows no other shared value (H4). The real site's secret key is a restricted key with only the permissions that DrillMap uses. Each site's message endpoint in Stripe points at that site and sends only the handled message types. The emergency guide has rotation steps for the Stripe key, the message secret, and the J8 price key. The rotation drill (H5) on the copy includes the first two. | Settings, Copy | Spec #680, H4, H5 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Fails: the emergency guide has no Stripe rotation steps ([#831](https://github.com/Jahazel/lsat-scheduler/issues/831)). Copy parts passed on `59f1003`, 2026-11-11; real-site parts not tested ([evidence](issue-695-payments-evidence.md)) |
| J8 | The prices in Stripe match the display prices. Before each release, `npm run check-stripe-prices` reads the real site's two Stripe prices by their IDs, from `STRIPE_SECRET_KEY`, `STRIPE_PRICE_WEEKLY`, and `STRIPE_PRICE_MONTHLY`. It sends GET requests only and never prints the key. For the real site, `STRIPE_SECRET_KEY` is a restricted live key (`rk_live_`) whose only permission is Prices: Read; the script refuses a full live secret key (`sk_live_`). Keep it only in the password manager. Set it in the shell for that one run and save it in no file (J7, H4): enter it with `read -rs STRIPE_SECRET_KEY && export STRIPE_SECRET_KEY`, so it stays out of shell history, run the check, then `unset STRIPE_SECRET_KEY`. Each is active, in US dollars, and recurs every 1 week or every 1 month. Each amount equals the prices module that the landing page and plan choice read. Run it again with the copy's settings to check the copy's test prices; it prints which mode it read. It exits 1 on a mismatch, a missing or refused setting, or a failed Stripe request; for a setting it prints the setting's name, never its value. A mismatch stops the release. | Auto, Settings | Spec #680 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Partly tested: code and the copy's test prices passed on `59f1003`, 2026-11-11; the real site's run waits for the release ([evidence](issue-695-payments-evidence.md)) |
| J9 | A held weekly schedule is never shown before the first charge succeeds. On the copy, with a Stripe test clock (a Stripe test feature that moves a subscription's time forward), save a held weekly schedule. Before the first charge, This week, Progress, every route, and every action return none of it and refuse its activity check-ins. After the first charge succeeds, This week shows it. When the first charge fails, the student is lapsed at once and the held weekly schedule stays hidden until they pay. | Auto, Copy | ADR 0008 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed: code on `59f1003`; on the copy, a failed first charge lapsed the student at once (2026-11-11), and a held weekly schedule stayed hidden until the first charge was marked paid (on `c389e45`, 2026-12-01, through a test-only edit) ([evidence](issue-695-payments-evidence.md)) |
| J10 | The server checks the plan at each weekly upload step that costs money. For a lapsed student and a student with no plan, both screenshot extraction routes and the weekly upload confirmation refuse with a planned refusal before any Anthropic call or save, also when the request is sent straight to the server. A student in the free week, on a paid plan, or retrying is allowed. | Auto, Copy | Spec #680, D1 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J11 | Each email address gets one free week in 12 months. An email in the used free week list gets a Checkout session with no free week, also after its Account is deleted and after every credential rotation in H5. The list holds only an email hash and a date. The daily cleanup removes rows older than 12 months. A different email address still gets a free week; see [Accepted risks](#accepted-risks). | Auto, Copy | Spec #680 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Partly tested: code, a lapsed student, and a deleted Account passed on `59f1003`, 2026-11-11; the check after the H5 rotation is not tested ([evidence](issue-695-payments-evidence.md)) |
| J12 | Account deletion ends the plan at once. On the copy, delete a test Account that has a plan. The Stripe subscription is cancelled before the Account is removed, and a test clock shows no later charge. If Stripe fails, the deletion does not finish; the student retry or the daily job finishes it (F1). A later message for the deleted Account changes nothing. | Copy | Spec #680, F1 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed on `59f1003`, 2026-11-11 ([evidence](issue-695-payments-evidence.md)) |
| J13 | After a restore (F4, I2), the deletion list runs first, and then the billing resync (`npm run resync-billing`) fetches each subscription from Stripe again. Each billing record matches Stripe. A deleted Account's plan does not come back. The email of each Account whose plan is in or had a free week is on the used free week list ([#783](https://github.com/Jahazel/lsat-scheduler/issues/783)). The replay copies the current branch's used free week list, so the email of an Account deleted after the backup stays on it ([#818](https://github.com/Jahazel/lsat-scheduler/issues/818)). | Copy | Spec #680, F4 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Not tested |
| J14 | After a copy run of every payment path, a search of the security log and the Vercel logs finds no Stripe secret key, message secret, signature header, full message body, card data, or full email. A receiver failure returns an error status so that Stripe sends the message again, and the security log has an entry with the same error code. | Copy | Spec #680, F5 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Partly tested: the database and the run's Vercel logs passed on `59f1003`, 2026-11-11, and the cancel path's logs passed on `c389e45`, 2026-12-01. The Hobby plan keeps 30 minutes to 1 hour of logs, so the failed-charge and renewal-failure logs expired before a search; that search moves to the full checklist run in [#79](https://github.com/Jahazel/lsat-scheduler/issues/79) ([evidence](issue-695-payments-evidence.md)) |
| J15 | The Stripe account uses two-step sign-in with a passkey or an authenticator app, with no text-message codes, on every login method. Recovery codes are kept as in H1. No other person has access, or each person has the smallest role that works. Managed Payments is on and works with free trials, or the owner confirmed the ADR 0007 fallback. Stripe's customer emails are on for receipts, failed payments, cancellations, and the free week reminder. Failed renewals reach their final result within 7 days. The Customer Portal allows a card change, a plan switch, and cancelling at the end of the free week or paid period. A plan switch charges or credits the unused part of the old plan, a switch to a cheaper or shorter plan waits for the end of the paid period, and a switch in the free week keeps the free week (owner decision B, 2026-11-10, [#683](https://github.com/Jahazel/lsat-scheduler/issues/683)). The method, the settings, and the date are recorded. | Settings | Spec #680, H1 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Passed: sign-in, recovery codes, and team, 2026-11-11; other settings recorded on #683, 2026-11-10; the cancellation email automation was added in the sandbox and live mode and its email arrived in the sandbox, 2026-12-01 ([evidence](issue-695-payments-evidence.md)) |
| J16 | Stripe Checkout and the Customer Portal open from DrillMap with every header in E4 and no CSP violation. The server sends the student only to an address that Stripe's API returned. The return addresses are fixed to the site's own origin, and no request can change them. | Real | Spec #680, E4 | Payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)) | Not tested |

## Unknown items

These items were not verified in issue 71. Rule 2 makes each one a failure until a person checks it and records the date.

| Item | Covered by |
| --- | --- |
| Anthropic Console two-step sign-in and login methods | H1 |
| Which credentials the real site actually uses. On October 6, 2026, the owner confirmed that the local database is the real one. | H4 |
| Other GitHub tokens, apps, and deploy keys | H5 |
| Vercel shareable links for old deployments | H5 |
| Log retention, redaction, and access | F5, F6 |
| Alert delivery | I3 |
| External backups and restore history | I1, I2 |
| Recovery codes for each provider account | H1 |
| GitHub branch protection (blocked by plan) | G3 |
| Whether the Stripe account can turn on Managed Payments with free trials | J15 |

## Recovery

- **Most data you can lose:** 1 day.
- **Longest time to recover:** 2 days.
- **Restore test:** once before launch, then every 3 months.
- **Plan:** Move to Postgres on Neon, chosen in [issue 78](issue-78-database-research.md#decision). The real site uses the Launch plan with a daily snapshot schedule, a history window of at least 1 day, and snapshot retention of 30 days or less. Neon can restore to any moment in the history window. The recovery targets do not change.

## Owner and alerts

The owner is the only person with provider access. The owner accepts this single-person risk. `GLOSSARY.md` names two admins. The other admin can get permission to pause the site later, without other provider access.

**Response times:**

- Acknowledge each alert within 1 day.
- For a spend alert or a suspected breach, pause extraction or the site within 1 day.

**Required alerts.** Each alert needs a delivery test before launch.

| Alert | Source |
| --- | --- |
| Anthropic spend at $5 and $8 | Anthropic Console |
| App spend at 80% of the limit | DrillMap |
| App extraction limit reached | DrillMap |
| Database problems | Neon (alert method not yet checked) |
| Site is down | A free external uptime check |
| Backup failed | The daily snapshot check |

**Emergency guide.** A runbook in `docs/runbooks/` lists the steps: pause the Vercel project, turn off extraction with the database switch, change the app extraction limit, revoke the Anthropic key, rotate the database, Google, and Stripe credentials, and sign out all sessions. Redeploying with new settings does not, by itself, revoke old copies.

## Ready and go

**Ready.** A readiness claim names:

- The exact version (commit SHA).
- The date of the checks.
- A link to the evidence for each check.
- Any accepted risks.

A readiness claim expires when any of these happens:

- The live version changes.
- A provider setting on this list changes.
- 30 days pass.

**Go.** The owner gives a separate written approval that names the same version. Only then does the owner start to promote DrillMap.

## Workflow for every change

This workflow applies before and after launch.

1. **Write the code.** Work from an issue.
2. **Check the risk.** If the change is a risky change, add or update its checks in this file. If the change stores new data, sends data to a new provider, or changes a retention period, update the privacy page in the same change.
3. **Run the tests locally.**
4. **Commit the checked changes.**
5. **Push.** GitHub runs the automatic checks. The copy of the site updates. The real site does not change.
6. **Try the change on the copy of the site.**
7. **Release.** Green on GitHub means the owner can release. Red means fix first. The owner releases that exact version.
8. **Run the short test on the real site** with test accounts.

If something goes wrong, use Vercel Instant Rollback to return to the last good version. Rollback does not restore database contents or revoke credentials.

## After launch

| When | What |
| --- | --- |
| Every release | The short test on the real site, and the price match in J8 (`npm run check-stripe-prices`, once with the real site's settings and once with the copy's) |
| A change to one area | All checks for that area |
| Every month | Review the provider settings in sections G, H, I, and J |
| Every 3 months | A restore test |

## Accepted risks

Add a row only after the owner's written decision.

| Risk | Reason | Protection used instead | Accepted by and date | Ends |
| --- | --- | --- | --- | --- |
| The database has no backups. The free Atlas plan has none (issue 71). Lost student data cannot be recovered. | The owner wants to choose the database before paying for backups. | Check I1 fails, so DrillMap is not promoted. Few students use the site. | The owner, October 1, 2026 | November 1, 2026, or earlier if daily backups run on the chosen database. Ended on October 19, 2026, when daily Neon backups started (#144). |
| The real site still uses Atlas, which has no backups, until the move to Neon. Lost data cannot be recovered. | The move to Neon is close. Atlas holds no real students, only the two Admin Accounts and test records (owner, 2026-10-18). | Daily Neon backups run for the new database. The final Atlas inventory in #146 stops the move if Atlas holds anything else. DrillMap is not promoted. | The owner, October 19, 2026 (#145) | The move to Neon, or November 1, 2026, whichever comes first. Ended on October 21, 2026, when the real site moved to Neon (#146). Atlas was deleted on October 22, 2026 (#147). |
| The move to Neon (#146) goes ahead without these checks: the full copy walkthrough on the release version; proof on the copy that a new build leaves the domain assignment unchanged; a 32-character copy database password (H3); a comparison of the real Auth.js secret with the local and copy values (H4); refusal of the copy database by `create-test-user` (H4); the stale-backup alert and first scheduled checker run (I1, I3, moved to #148); the paid real-screenshot test; and drag and drop on onboarding Step 3. | No real students use DrillMap. The owner wants the move done now and the remaining checks done later. | Release by hand, with the old Atlas version kept for recovery. Final Atlas inventory before the move. Fresh Google sign-in for both Admins after the move. Bounded live checks in #146. DrillMap is not promoted. | The owner, October 19, 2026 (#145) | The first promotion of DrillMap, or November 30, 2026, whichever comes first. Each check must pass by then. Status on October 22, 2026: the release was `315fad4`, so the copy checks that passed on `4170ab8` in #145 do not count for the release version. `create-test-user` refusal passed in #188. The first scheduled checker run passed on October 20, 2026. The stale-backup alert has not run and moved to Stage 7 (see the next row). The fresh sign-in of Admin 2 after the move is open in #216. On October 27, 2026 (#318), the owner made the copy switch to each merged build by itself, so the domain-assignment proof is checked in the real project's settings instead of on the copy. See the [Stage 3 evidence](issue-148-stage3-evidence.md#still-open). |
| The 30-day backup age alert (I1, retention) is not proven on the live backup checker before Stage 3 closes. A backup older than 30 days might not alert. | No backup can be 30 days old before November 17, 2026, and the rules forbid a false age. The owner wants Stage 3 finished on October 20, 2026. | The checker's retention rule is covered by local tests with exact age limits. Neon keeps backups for 14 days, below the 30-day limit. Stage 7 runs this check with its five-alert proof. DrillMap is not promoted. | The owner, October 20, 2026 (#148) | The Stage 7 alert proof, or the first promotion of DrillMap, whichever comes first. |
| The stale-backup alert (I1, I3) is not proven before Stage 3 closes. No checker run has reported `stale`, so a backup older than 24 hours might not alert the owner. | The owner wants Stage 3 closed now instead of waiting a day for an old backup on the copy. | The checker's freshness rule is covered by local tests with exact age limits. The missing-backup alert (`no-snapshots`) and checker-failure alerts reached the owner on the same alert path (#142, #144). Stage 7 runs this check with its five-alert proof. DrillMap is not promoted. | The owner, October 22, 2026 (#148) | The Stage 7 alert proof, the first promotion of DrillMap, or November 30, 2026, whichever comes first. November 30 comes from the move exception above. |
| A GitHub secret holds the production password of the migration role `drillmap_migrator`, which owns the app tables. A leaked value can delete all app data. This replaces the Stage 3 rule that no script or service holds a production administration password (#148). | Manual migrations in Neon's SQL Editor can be forgotten or run in the wrong order, and then the live site breaks. Releases will become regular before launch (#220). | The role cannot create roles or databases. The production secret lives only in the `migrations-production` environment: runs from `main` only, after the owner's approval. The workflow refuses a host that does not match its job and runs on the copy first. Local scripts refuse the production hosts. Vercel builds never run migrations. Neon restore is the recovery. See the [release migrations runbook](../runbooks/release-migrations.md). | The owner, October 24, 2026 (#220) | Launch approval. The owner decides again in the written launch approval. |
| A person can get a second free week with a different email address. J11 matches only the exact email. | Each extra free week costs DrillMap a few cents of screenshot scans. A stronger check, such as a stored card ID, adds stored data and work. | The abuse limits in C1 and C3 apply. The Anthropic $20 monthly limit and the app monthly limit cap the total cost. Until December 1, 2026, a card was also required to start each free week; [ADR 0009](../adr/0009-the-free-week-needs-no-card.md) removed that control. | The owner, November 9, 2026 (#682). The owner accepted the risk again without the card on December 2, 2026 (#1102). | Three months after the first promotion of DrillMap. The owner then decides again. |
| The first promotion of DrillMap goes ahead before the launch checklist is complete. These checks have not passed: the Stage 6 copy run in #360 (E1, E3, E4 with the CSP enforced, A5, F1, F2, F4, F5, F6, and the log search); the open payment checks in #695 (a failed first charge, a renewal failure that ends as lapsed, the cancellation email, J7 Stripe key rotation in #831, J13, the rest of J14, and J16 on the real site); and Stage 7 in #79 (restore practice, the proof that each alert arrives, and the full checklist on one exact version). The rows above that end at the first promotion stay open under this row: the checks left from the move to Neon, the 30-day and stale-backup alerts, and the production migration secret. | Few or no students are expected yet. The owner wants DrillMap open to the public now and the remaining checks done after. | The owner ran the main student path on the copy of the site on `bcbee8f2`, 2026-11-16, and every step passed: Google sign-up and sign-in, onboarding, plan choice with a good test card (free week started) and a declined test card (no plan), a weekly upload with a real scan, a This week check-off, Progress, a cancel in the Customer Portal (access kept to the free week end), and Account deletion (gone from the Admin pages). The release follows the [release migrations runbook](../runbooks/release-migrations.md): a Neon restore point, migrations with the owner's approval, and the app role grants. Before any student pays, the real site gets its live Stripe webhook endpoint and `STRIPE_WEBHOOK_SECRET`, and the owner completes one live payment and cancels it in the free week. The Anthropic $20 monthly limit, the app monthly limit, the emergency switch, daily Neon backups, and the backup checkers stay on. | The owner, November 16, 2026 | November 30, 2026. Each check must pass by then, or the owner decides again in writing. The owner decided again on December 1, 2026: the next row replaces this one. |
| The real site stays open to the public after November 30, 2026, before the launch checklist is complete. These checks have not passed: E3 `private` on Server Action replies (#972); the real-site parts of A5, E2, E3, J7, J8, and J16; J11 after the H5 rotation; J13; the rest of J14; and Stage 7 in #978 (the package audit and secret scan, the alert setup and the proof that each alert arrives, the provider settings record, the rotation drill and emergency steps, the restore practice, the full checklist on one release candidate, the live checks, and the readiness record). The rows above that end at the first promotion stay open under this row: the checks left from the move to Neon, the 30-day and stale-backup alerts, and the production migration secret. | Few students use the site. The checks left need the owner's accounts and take more than one day. Closing the site until they pass would stop students who use it now. | Every check that the copy of the site can run before Stage 7 has passed: the Stage 6 copy run in #360 on `aed506c` (2026-11-19), except #972, and every payment path in #695 (2026-11-11 to 2026-12-01, [evidence](issue-695-payments-evidence.md)). The real site has its live Stripe webhook endpoint and `STRIPE_WEBHOOK_SECRET`, and the owner's live payment and free week cancel passed at the 2026-11-16 release (#79). The Anthropic $20 monthly limit, the app monthly limit, the emergency switch, daily Neon backups, and the backup checkers stay on. Any new release follows the [release migrations runbook](../runbooks/release-migrations.md). | The owner, December 1, 2026 (#79) | December 31, 2026. Each check must pass by then, or the owner decides again in writing. |

## Remediation handoff

This work follows from the decisions above. Issue 69 keeps implementation out of scope, so no implementation tickets exist yet.

**Operations**

1. Make the four Anthropic changes in [Until launch](#until-launch). Done on October 1, 2026.
2. Urgent: give your computer its own database and credentials, then replace the four real-site credentials. See [Until launch](#until-launch).
3. Move DrillMap to Postgres on Neon and set up daily backups there. Follow the [rules for the move](issue-78-database-research.md#decision). The new databases start separate, so this also covers the database part of step 2. Done on October 21, 2026 (#144, #146).
4. Create the copy of the site: a separate Vercel project, its own database, its own Google sign-in client, and a separate Anthropic workspace with its own key and a $5 monthly limit.
5. Turn off automatic production deploys on the real site. Release by manual promotion only. Done: automatic domain assignment is off on the real project (#143, #145). The copy project switches by itself after its copy migration passes (owner, October 27, 2026, #318).
6. Give the real site a Neon role, made in SQL, that can only read and write DrillMap's tables. After the two admin accounts work on Neon, delete the Atlas project. Done: the role was made on October 18, 2026 (#143). Atlas was deleted on October 22, 2026, after Admin 1 worked on Neon, under an owner decision of October 21, 2026 (#147).
7. Turn on two-step sign-in on every provider account and login method. Turn on Dependabot alerts and security updates.
8. Set up the six alerts and test each one.
9. Write the emergency guide in `docs/runbooks/`, with the rotation steps for each credential.
10. Run the first restore test and the first rotation drill.

**Automation**

11. Complete the GitHub Actions workflow so all required automatic checks run after every push, including `npm audit --omit=dev` and gitleaks. The committed workflow at `1a39e04` runs lint, typecheck, and tests on main pushes and pull requests. A concurrent uncommitted update observed during the final assessment adds all-push triggers, a runtime audit, and a full-history secret scan. Its successful execution and coverage remain unverified.
12. Add a rule to `AGENTS.md`: a risky change must read this file and add or update its checks.
13. Add a fake extractor for tests, for your computer, and for the copy of the site.
14. Make every script that deletes or changes data refuse the real database host.

**App fixes**

15. Build the protections in sections A to F under the settled policies. Follow the dependency order in [the final assessment](issue-69-assessment.md#prioritized-remediation-plan).

## Policy tickets

Created on October 1, 2026, as children of issue 69. None blocks issue 73. Account security (#74) was decided on October 2, 2026. Its rules are in [issue-74-decisions.md](issue-74-decisions.md). Abuse and extraction (#75) was decided on October 2, 2026. Its rules are in [issue-75-decisions.md](issue-75-decisions.md). Browser and data (#76) was decided on October 5, 2026. Its rules are in [issue-76-decisions.md](issue-76-decisions.md). Infrastructure (#77) was decided on October 6, 2026. Its rules are in [issue-77-decisions.md](issue-77-decisions.md). Database research (#78) was decided on October 6, 2026. Its findings are in [issue-78-database-research.md](issue-78-database-research.md). The owner settled the Neon access and monitoring rules during the final assessment on October 6, 2026; see [issue-69-assessment.md](issue-69-assessment.md#neon-access-and-monitoring-decisions).

| Ticket | Type | Scope |
| --- | --- | --- |
| Account security ([#74](https://github.com/Jahazel/lsat-scheduler/issues/74)) | Decision | Email verification, Google ID storage, account linking, password policy, reset, existing-account migration, session length, revocation timing, sign-out everywhere, recent sign-in for deletion, admin MFA, Google client publishing |
| Abuse and extraction ([#75](https://github.com/Jahazel/lsat-scheduler/issues/75)) | Decision | Signup, login, and lead limits; upload formats, size, and pixels; limit per student; retries; parallel requests; budget counting; the emergency switch; where hand-entered analytics snapshots come from |
| Browser and data ([#76](https://github.com/Jahazel/lsat-scheduler/issues/76)) | Decision | CSP and header policy, SameSite value, deletion handling, data retention, log retention, which events to log, privacy page text |
| Infrastructure ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)) | Decision | Database network access, least-privilege database user, separate credentials, credential rotation, dependency response times, two-step sign-in on provider accounts, Dependabot and secret scanning |
| Database research ([#78](https://github.com/Jahazel/lsat-scheduler/issues/78)) | Research | Keep MongoDB Atlas or move to hosted Postgres. Decided: Postgres on Neon |

## Decisions recorded

All decisions were made by the owner on October 1, 2026, in the issue 73 discussion.

| Topic | Decision |
| --- | --- |
| Signup now | Keep it open. Do not promote yet. |
| Strictness | Every check must pass. The owner can accept a named risk in writing, with an end date. |
| Unknown items | Count as failures. |
| Ready and go | Two separate steps. Readiness expires after 30 days or on any change. |
| Where checks run | The copy of the site first, then a short test on the real site. |
| Real model calls on the copy | A fake extractor by default. Real calls only in a separate workspace with a $5 limit. |
| Release control | Manual release only. |
| Recovery targets | At most 1 day of data loss and 2 days to recover. |
| Backups | Decide the database first, in the research ticket. Then set up daily backups on the database you choose. On October 6, 2026, the owner chose Postgres on Neon (issue 78). |
| Owner | The owner alone, with the risk accepted. Respond within 1 day. |
| Alerts | Five alerts, each tested. Six since October 23, 2026: [issue 245](https://github.com/Jahazel/lsat-scheduler/issues/245) adds the warning at 80% of the app limit. |
| Spend until launch | $20 Anthropic limit, no new credit, and emails at $5 and $8. |
| Rechecks | Each release, each changed area, monthly, and every 3 months. |
| Meaning of launch | Start to promote DrillMap. |
| New features | A risky change adds its own checks. Payments need a new review. |
| How the checklist runs | An agent rule, automatic tests on GitHub, and a stop before release. |
| Deliverable | This file, five child tickets, and summary comments on issues 73 and 69. |

The owner decided the account security rules on October 1 and 2, 2026, in the issue 74 discussion. See [issue-74-decisions.md](issue-74-decisions.md). They set checks B1 to B10 and H6.

The owner decided the abuse and extraction rules on October 2, 2026, in the issue 75 discussion. See [issue-75-decisions.md](issue-75-decisions.md). They set checks C1 to C6 and D2.

The owner decided the browser and data rules on October 5, 2026, in the issue 76 discussion. See [issue-76-decisions.md](issue-76-decisions.md). They set checks A5, E1 to E4, F1, and F3 to F6.

The owner decided the infrastructure rules on October 6, 2026, in the issue 77 discussion. See [issue-77-decisions.md](issue-77-decisions.md). They set checks G1, G2, and H1 to H5.

The owner chose Postgres on Neon on October 6, 2026, in the issue 78 discussion. See [issue-78-database-research.md](issue-78-database-research.md#decision). It sets checks I1 and I2. The owner settled the replacement Neon network, database-role, owner-access, and monitoring rules on October 6, 2026, during [the final assessment](issue-69-assessment.md#neon-access-and-monitoring-decisions). H2, H3, and I1 now use those rules. F4 also requires actual snapshot-age checks for Neon's retention exception. No check passes merely because its policy is decided.

The payment security review for [issue 682](https://github.com/Jahazel/lsat-scheduler/issues/682) set checks J1 to J16 on November 9, 2026, from the payments spec ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)). The owner approved the checks on November 9, 2026, in the issue 682 discussion. The owner also decided that an Account with a plan that becomes an admin loses its plan at once (J6), and accepted the free week risk in [Accepted risks](#accepted-risks).

## Standards references

Requirement IDs come from [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/blob/v5.0.0_release/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv). They mark relevant requirements. They are not a certification.

| Section | ASVS IDs |
| --- | --- |
| A. Student data and admin powers | `v5.0.0-8.2.1`, `v5.0.0-8.2.2`, `v5.0.0-8.3.1` |
| B. Sign-in and accounts | `v5.0.0-6.2.4`, `v5.0.0-6.2.5`, `v5.0.0-6.2.8`, `v5.0.0-6.2.12`, `v5.0.0-6.3.3`, `v5.0.0-7.4.1`, `v5.0.0-7.4.2` |
| C. Abuse limits and spending | `v5.0.0-6.1.1`, `v5.0.0-6.3.1`, `v5.0.0-2.4.1` |
| D. Screenshots and model output | `v5.0.0-5.2.1`, `v5.0.0-5.2.2`, `v5.0.0-1.2.4` |
| E. Browser protections | `v5.0.0-3.4.1` to `v5.0.0-3.4.6`, `v5.0.0-3.3.1`, `v5.0.0-14.3.2` |
| F. Deletion, privacy, errors, logs | `v5.0.0-14.1.2`, `v5.0.0-14.2.3`, `v5.0.0-14.2.4`, `v5.0.0-16.2.5`, `v5.0.0-16.3.1`, `v5.0.0-16.3.2` |
| G. Dependencies and code | `v5.0.0-15.1.1`, `v5.0.0-15.1.2`, `v5.0.0-15.2.1` |
| H. Provider access | `v5.0.0-13.2.1`, `v5.0.0-13.2.2`, `v5.0.0-13.3.1`, `v5.0.0-13.3.2` |
