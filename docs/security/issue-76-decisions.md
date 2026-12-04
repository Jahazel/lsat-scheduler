# Browser and data rules

Decisions for [issue 76](https://github.com/Jahazel/lsat-scheduler/issues/76), under [issue 69](https://github.com/Jahazel/lsat-scheduler/issues/69). Decided by the owner on October 5, 2026, America/Chicago, against checkout `c9b2304`.

**Status: decided.** These are rules for later work. None of them is built yet. The checks in [release-gate.md](release-gate.md#e-browser-protections-and-private-responses) still fail until the code passes them.

The evidence comes from issue 70 findings F11, F12, F13, and F15, and from issue 71. Recent sign-in for deletion and sign-out on all devices come from [issue 74](issue-74-decisions.md). The limit refusals that the log records come from [issue 75](issue-75-decisions.md).

## Words in this file

- **Cookie** means a small piece of data that the site stores in the browser. DrillMap uses one to keep a person signed in.
- **SameSite** is a cookie setting. It tells the browser when to send the cookie with a request that starts on another website.
- **Forged request** (CSRF) means a request that another website makes the student's browser send to DrillMap without the student knowing.
- **Origin header** is a label that the browser adds to a request. It names the website that sent the request. A website cannot fake it.
- **Header** means an instruction that the site sends with a response. The browser obeys it.
- **CSP** (Content Security Policy) is a header that tells the browser which scripts it may run.
- **Nonce** means a random value that changes on every request. With a nonce CSP, only scripts that carry the current nonce can run.
- **Cache** means a saved copy of a response, in the browser or on a CDN server between the site and the browser.
- **Transaction** means a group of database changes that succeed together or fail together.
- **Restore** means copying an old backup back into the database after a failure.
- **Lead** means an email address from the form on the landing page. A lead is not an Account. The form was removed on [issue 303](https://github.com/Jahazel/lsat-scheduler/issues/303). The `leads` table and every old lead were dropped on [issue 349](https://github.com/Jahazel/lsat-scheduler/issues/349). DrillMap keeps no leads.
- **Security log** means the list of security events that the app records.
- **Hash** means a one-way scramble of a value. Nobody can read the value back from it.
- **Private response** means any page or API response that reads a session.

## What the app does today

- Auth.js cookies use HttpOnly and SameSite=Lax. They use Secure on HTTPS (F12). The real site was not checked.
- Server Actions check the Origin header. The approval and extraction Route Handlers do not. Approval accepts any content type (F12).
- `next.config.ts` sets no CSP, framing, referrer, content-type, HSTS, or permissions header (F13). The landing page on the real site sent none of these headers (issue 71).
- Private JSON handlers set no `Cache-Control` header (F13).
- Account deletion removes records one at a time, with no transaction or retry. A failure can leave part of the data (F11).
- Account deletion does not remove the lead with the same email (F11).
- The privacy page promises encrypted backups that expire in 30 days. No backups exist (issue 71). The page does not say that screenshots go to Anthropic, which keeps them for 30 days.
- The AI disclosure page is a placeholder. It says AI makes the weekly plan. Only screenshot extraction uses AI.
- No security log exists. Vercel keeps runtime logs for 1 hour on the Hobby plan ([runtime logs](https://vercel.com/docs/logs/runtime)).
- Some failures have no safe response branch, such as a bad upload body or a bad student ID (F15).

## Decisions

### Cookies

1. The session cookie is Secure, HttpOnly, and SameSite=Lax.

**Why:** Strict sends no cookie when a person clicks a link from another site. The verification and reset links from issue 74 come from email, and the Google sign-in return comes from Google. Rule 2 gives the real protection against forged requests.

### Forged requests

2. One shared check runs on every request that changes data, before any write, email, or Anthropic call.
3. The `Origin` header must equal the DrillMap site origin. A request with a different or missing `Origin` is refused with HTTP 403.
4. JSON routes need `Content-Type: application/json`. Only the extraction route accepts `multipart/form-data`. A wrong content type is refused with HTTP 415.
5. Each refusal goes in the security log (rule 27).

**Why:** A secret token in each request adds little for a site with SameSite=Lax cookies and an Origin check.

Built on [issue 337](https://github.com/Jahazel/lsat-scheduler/issues/337):

- The proxy applies one pure function, `requestPolicy`, before any page, Server Action, or Route Handler runs.
- "Changes data" means every method except GET, HEAD, and OPTIONS.
- The site origin comes from `SITE_URL`, the same setting as the email links. A local run without it uses `http://localhost:3000`. A Vercel place without it refuses every request that changes data.
- Server Actions accept the two content types that Next.js 16 sends: `text/plain` for encoded arguments and `multipart/form-data` for arguments that hold a file or form data. A plain HTML form's `application/x-www-form-urlencoded` gets HTTP 415.
- The two extraction routes accept only `multipart/form-data`. Every other `/api/` route accepts only `application/json`.
- Two routes are exempt. The Auth.js routes under `/api/auth/`: Google's redirect back is a GET, and Auth.js checks its own CSRF token on its POSTs. The daily cleanup cron route: Vercel calls it with a GET and the cron secret.
- Each refusal writes one `forged_request_refused` entry with the result `wrongOrigin`, `noOrigin`, or `wrongContentType`. The entry names the route template, never the typed path. A path that is not an app route is logged as `/other`. Migration `0016_forged_request_event` adds the event to the check list.

### Content Security Policy

6. Every page response sends a CSP with a fresh nonce for each request: `script-src 'self' 'nonce-…' 'strict-dynamic'` and `style-src 'self' 'nonce-…'`.
7. The CSP also holds `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and `frame-ancestors 'none'`. A new source is added only when a feature needs it.
8. Pages render on each request so that the nonce works.
9. The CSP runs in report-only mode on the copy of the site first. It is enforced when sign-in, onboarding, upload, this week, progress, and the admin pages work with no CSP reports.

**Why:** A CSP that allows inline scripts does not stop an injected script. Most DrillMap pages already render on each request because they need a session, so the cost is small. Google sign-in is a redirect, not a script, so the CSP does not affect it.

**Owner decision, October 28, 2026 ([#348](https://github.com/Jahazel/lsat-scheduler/issues/348)): style attributes are allowed.** The CSP adds `style-src-attr 'unsafe-inline'`. This replaces the strict reading of rule 6 for style attributes only. `<style>` elements still need the nonce, and `script-src` stays strict.

**Why:** The bars in Progress, onboarding, the week preview, and the progress bar set their size with style attributes. A style attribute cannot run a script.

Built on [issue 350](https://github.com/Jahazel/lsat-scheduler/issues/350):

- The full CSP is `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'`; `style-src 'self' 'nonce-…'`; `style-src-attr 'unsafe-inline'`; `img-src 'self' blob: data:`; `font-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`. Development also allows `'unsafe-eval'` in `script-src`, because React uses `eval` there to show server error stacks in the browser.
- `requestPolicy` makes a new nonce and the CSP for each request. The proxy puts the CSP on the request, where Next.js reads the nonce and adds it to its scripts and styles, and on the response.
- Every page already renders on each request, because the root layout reads the session. The production build lists every route as dynamic.
- `CSP_MODE` chooses the mode. Unset, the header is `Content-Security-Policy-Report-Only`. `CSP_MODE=enforce` makes it `Content-Security-Policy`. Turning on enforcement is a setting change and a new deployment, with no code change.

### Other headers

10. Every response sends:
    - `X-Frame-Options: DENY`
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Strict-Transport-Security: max-age=63072000`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
11. HSTS does not use `includeSubDomains` or `preload`, because DrillMap uses a `vercel.app` address.

Built on [issue 350](https://github.com/Jahazel/lsat-scheduler/issues/350): the proxy sets these headers from `requestPolicy` on every response it handles, including redirects and refusals. `next.config.ts` sets the same headers on the static files that the proxy skips. The email verification and reset pages send `Referrer-Policy: no-referrer` in place of the default, because their URLs hold a token.

### Private responses

12. Every private response sends `Cache-Control: private, no-store`. This covers pages, Route Handlers, and Server Action responses. Exception (owner, 2026-12-01, [#972](https://github.com/Jahazel/lsat-scheduler/issues/972)): a Server Action reply may send `no-store` without `private`, because Next.js writes its own `Cache-Control` on it and `no-store` already stops every cache from keeping it.
13. Public pages may be cached: the landing page, the legal pages, login, and signup.
14. Sign-out ends with a full page load. It sends no `Clear-Site-Data`: Chrome holds that page until it has wiped its whole cache, and Log out hung. The owner chose on November 4, 2026 to drop the header. Rule 12 keeps private pages out of the browser's HTTP cache and the CDN, and the full page load clears the router's memory. The back-forward cache is checked by hand in launch check A5.

Built on [issue 352](https://github.com/Jahazel/lsat-scheduler/issues/352): `requestPolicy` holds the public list (`PUBLIC_PAGES`): the landing page, the three legal pages, login, signup, forgot password, and the two email-link pages. A GET, HEAD, or OPTIONS request to one of them keeps the header Next.js sends. Every other response the proxy handles gets `private, no-store`, including every request that changes data, on a public page too. A new route is private until it is added to the list. A Server Action that answers without a redirect is the one gap: Next.js sets `no-cache, no-store, max-age=0, must-revalidate` on it after the proxy runs, and has no setting to change that. That value still holds `no-store`, so no cache keeps the answer. "Log out", "Sign out of all devices", password change, and Account deletion end with a full page load of the address `afterSignOut` builds ([issue 399](https://github.com/Jahazel/lsat-scheduler/issues/399) added the last two). A full page load is needed because a Server Action redirect stays inside the page: the Back button showed the signed-out student's Account page from the router's memory.

### Account deletion

15. Step 1 marks the Account as "deleting." From then on, every protected request is refused, through the session check in issue 74 rule 24.
16. Step 2 deletes, in one transaction, the Account, the Student, its analytics snapshots, weekly schedules, and activity check-ins.
17. Step 2 also adds a row to the deletion list (rule 30).
18. If step 2 fails, the student sees a message that deletion will finish. A retry by the student or a daily job finishes every Account marked "deleting."
19. A retry never removes the mark and never restores access.

Built on [issue 351](https://github.com/Jahazel/lsat-scheduler/issues/351):

- Migration `0017_two_step_deletion` adds `accounts.deleting_since` and the `deletion_list` table. A trigger refuses any change to `deleting_since` once it is set, for every database login. The app role can add deletion list rows, and cannot read, change, or delete them. It removes rows older than 30 days only through `prune_deletion_list()`, as it does for the security log. The owner approved this stricter grant on October 29, 2026, in place of the ticket's "insert and delete." Issue #777 adds `is_on_deletion_list(uuid)` in migration `0023_deletion_list_check`: the app role can ask whether one Account ID is listed, so the Stripe message receiver can end a plan that Checkout started after its Account was deleted. It still cannot read the rows.
- Step 1 sets `deleting_since` after the Recent sign-in, `DELETE`, and current password checks. The session check refuses a marked Account the same way it refuses a Disabled one.
- Step 2 deletes the marked Account and adds its deletion list row in one transaction. Step 2 never deletes an unmarked Account. The deletion list row holds the email hash from the security log's keyed hash.
- If step 2 fails, the student is signed out to Login, which shows the "deletion will finish" message. The failure is in the security log with its code, and the `account_deletion` entry has the result `willFinish`.
- The student retry is a sign-in, because a marked Account has no session. A Google sign-in, or a password sign-in with the right password, runs step 2 and is always refused. Login then says the Account is deleted, or shows the "will finish" message again. The `sign_in` entry has the result `accountDeleted` or `deletionWillFinish`.
- The owner approved the two Login texts on October 29, 2026: "Your Account is being deleted." and "Your Account is deleted." The first gives no time, because a fault that repeats can delay the daily job past one day.
- The privacy page states the first approved deletion list sentence: "We keep only a short record that holds your Account ID and a scrambled form of your email." The second approved sentence is left out: it promises that a restore cannot bring data back, which needs deletion replay ([issue 353](https://github.com/Jahazel/lsat-scheduler/issues/353)). Rule 36 allows only true statements. The owner decided on October 29, 2026 to leave the 30 days off the page until then. Issue 353 adds the second sentence with the restore sentence. Issue 353 added both.
- The daily job runs step 2 for every marked Account, then deletes deletion list rows older than 30 days (rule 24).

### How long data is kept

20. Account data stays until the student deletes the Account.
21. An Account with no sign-in for 2 years gets a warning email. If there is still no sign-in 30 days later, the app deletes it with rules 15 to 19.
22. DrillMap keeps no leads. The `leads` table is dropped.
23. Security log entries are deleted 90 days after they are written.
24. Deletion list rows are deleted 30 days after they are written.

**Why:** LSAT study usually lasts months. Two years keeps data for students who come back after a break.

Built on [issue 354](https://github.com/Jahazel/lsat-scheduler/issues/354) (rule 21):

- Migration `0018_inactive_accounts` adds `accounts.last_signed_in_at` and `accounts.inactive_warning_sent_at`. Every Account that existed before it gets the migration time as its last sign-in. A new Account starts with the time it was created.
- Each successful Google or password sign-in sets `last_signed_in_at` and clears `inactive_warning_sent_at`. A refused sign-in (wrong password, Disabled Account, Deleting Account) changes neither.
- The daily job emails each Account with no sign-in for 2 years and no warning yet through the email sender, one at a time. It locks the Account's row while it sends, and sets `inactive_warning_sent_at` in the same transaction only when the email was sent. So two runs at once cannot warn the same Account twice, and a run that stops mid-send records no warning. When the email is not sent, the next run tries again. If a run stops after the email is sent but before the time is saved, the next run sends it again: a rare second warning is safer than a deletion with none.
- A sign-in that the daily job marks "deleting" while the sign-in runs is refused like any sign-in of a Deleting Account.
- The daily job marks "deleting" (step 1) each Account warned 30 or more days ago, then finishes it with step 2 and its deletion list row in the same run.
- The rule covers every Account, including Disabled and Admin Accounts.
- The warning email's text is proposed in the PR for issue 354 and waits for the owner's approval.

Changed by the owner on October 28, 2026 (owner decision 2 on [issue 348](https://github.com/Jahazel/lsat-scheduler/issues/348)), built on [issue 349](https://github.com/Jahazel/lsat-scheduler/issues/349):

- The `leads` table is dropped. Migration `0015_drop_leads` deletes the table and every old lead.
- This replaces rule 22. It also replaces the lead parts of rule 16 (delete the lead with the same email) and rule 31 (delete each restored lead).
- No lead retention or lead matching is built. The privacy page does not name leads.

### Security log

25. The security log is a collection in the main database. The database deletes old entries automatically (rule 23).
26. Each entry holds the time, the event, the result, the Account ID, the IP address, and the route. For a failed sign-in with an unknown email, the entry holds a hash of the email instead of an Account ID.
27. The app logs these events:
    - Sign-in success and failure
    - Sign-out on all devices
    - Email verification
    - Password reset request and completion
    - Password change
    - Admin role change
    - Account deletion
    - Refused access to another student's data
    - Refused admin action
    - Each limit refusal from issue 75
    - The extraction budget cutoff and the emergency switch change
    - Refused forged requests (rules 3 and 4)
    - Refused Stripe messages
    - Unexpected errors (rule 29)
28. An entry never holds a password, token, cookie, reset link, screenshot, model output, request body, or full email address.

Added by the owner on October 28, 2026, on [issue 316](https://github.com/Jahazel/lsat-scheduler/issues/316):

- When an Account is deleted, its security log entries stay until their 90 days end. The Account ID in them becomes empty. The time, event, result, route, and IP address stay.
- The Admin role change and the emergency switch change are made outside the app, with `npm run make-admin` or SQL. Database triggers record them, so every path makes an entry.
- Refused forged requests are recorded when the check for rules 2 to 5 is built ([issue 337](https://github.com/Jahazel/lsat-scheduler/issues/337)).

Built on [issue 355](https://github.com/Jahazel/lsat-scheduler/issues/355):

- Each model reply that fails a model output check writes one `model_reply_refused` entry. Its result names the failed check: `wrongTool` (no tool call, or another tool), `unknownLabel` (a question type, passage type, priority, page, or result that is not on the list), `tooManyRows` (more rows or tags than allowed), `badTrueFalse` (a true/false field that is not true or false), `badNumber` (an accuracy, score, or test, section, or question number that is out of range, not whole, or not a number), `noValues` (see issue 974 below), or `wrongShape` (anything else, such as a missing rows list). The entry also holds the number of rows in the reply, or no number when the reply has no rows list. It holds no label, value, accuracy, model output, or screenshot. Migration `0019_model_reply_event` adds the event and the `row_count` column, which only this event may fill.
- When a reply fails more than one check, the entry names the first one the checks find.
- A Google sign-in that ends before DrillMap's sign-in check runs writes one `sign_in` entry with no Account. Google sends a cancel back with `error=access_denied`, and Auth.js then sends Login `error=Configuration`, as it does for a real setup fault. The entry tells them apart by Google's own `error` value: `access_denied` records `googleCancelled`. Any other Google error, or a Login `error=Configuration` with no Google error, such as a failed token exchange, records `setupFault`.

Built on [issue 974](https://github.com/Jahazel/lsat-scheduler/issues/974) (owner decision, 2026-12-01):

- An LR analytics reply with at least one row, where no row has an accuracy or a priority tier, fails the `noValues` check. A practice-test page gives this reply. The refusal writes one `model_reply_refused` entry, like every other check, and the Student sees "We found no accuracy or priority in that screenshot. Choose your Logical Reasoning analytics screenshot." (HTTP 422). A reply with no rows keeps its own path: the Student sees the no-LR-rows message, and nothing is logged.

Built on [issue 685](https://github.com/Jahazel/lsat-scheduler/issues/685):

- Each Stripe message that the Stripe message receiver refuses writes one `stripe_message_refused` entry. A message about a subscription older than the Account's current one changes nothing and writes no entry. Its result is `badSignature` (no signature, a wrong or stale one, or a changed body; the receiver answers HTTP 400), `unknownAccount` (no Account ID on the subscription, or no such Account), `deletedAccountPlanEnded` (the Account is on the deletion list, so the receiver ended its still-open plan in Stripe at once; issue #777), `adminAccount`, or `otherAccount` (another Account's billing record holds the Stripe customer or subscription, or the customer differs from the Account's billing record). The entry names the Account only for `adminAccount` and `otherAccount`. It holds no signature, message body, or Stripe ID. Migration `0021_stripe_messages` adds the event to the check list.

**Why:** Vercel Hobby keeps logs for 1 hour, which is too short to look into an attack. A database collection needs no new provider, as with the issue 75 counters. Ninety days is long enough to find slow attacks.

### Errors

29. Every unexpected failure returns one plain message, "Something went wrong. Try again.", and a short error code. The security log stores the same code with the time, the route, the error type, and the IP address of the request.

**Owner decision, October 28, 2026 ([#380](https://github.com/Jahazel/lsat-scheduler/issues/380)): failure entries store the IP address.** Rule 29 listed only the code, time, route, and error type, while rule 26 says each entry holds the IP address. Rule 29 now matches rule 26, so the owner can link a failure to the device or network that caused it. The address is read and checked as on every other entry: a missing or malformed address, or one that cannot be read, stores `unknown`, and the failure still answers with its code.

### Restores

30. The deletion list holds the Account ID, a hash of the email, and the date. It holds nothing else.
31. After every restore, the app runs the deletion list again before the site opens. This deletes each restored Account and its records.
32. No backup is kept longer than a deletion list row (rule 24).

**Why:** Without rule 31, a restore from a backup made before a deletion brings the deleted Account back. Atlas Flex keeps backups for 8 days, so 30 days leaves a wide margin.

Built on [issue 353](https://github.com/Jahazel/lsat-scheduler/issues/353):

- `npm run replay-deletions` reads the deletion list from the current branch (`DELETION_LIST_URL`) and runs it on the restored branch (`DATABASE_URL`). In one transaction it deletes each restored Account whose ID is listed or marked deleting on the current branch, or whose email gives a listed hash under the site's `EMAIL_HASH_SECRET`, with all its records through the database cascades. It copies the listed rows, and a row for each Account it deletes, to the restored branch, so that branch keeps the list. It prints only the number of list rows and the number of deleted Accounts. A second run deletes nothing.
- The replay reads the list from the current branch, because a restored branch holds the list from the backup time, without the deletions made since.
- Both settings pass the same host check as the other scripts: a local database or an approved copy host. The replay cannot reach production. How to run it on a production restore is open for the owner.
- `npm run check-backup-ages` reads every Neon snapshot and every branch except the active one (`BACKUP_BRANCH_ID`). It fails when any can hold data older than 30 days, and names each by its Neon name only. A snapshot is aged by the backup checker's rule. A branch is aged from the oldest of its creation time, its parent point in time, and the backup it was restored from. A branch restored from a backup that Neon no longer lists fails with an unknown age.
- The [restore runbook](../runbooks/restore.md) and the [emergency guide](../runbooks/emergency.md#restore-the-database-from-a-backup) restore into a new branch, run the age check and the replay before the site uses it, and remove expired copies and unused restore branches afterwards.
- The privacy page adds "After a restore, we delete again every Account that was deleted before." and the second deletion list sentence: "We use it for 30 days to make sure a restore from backup cannot bring your data back."

### Screenshots

33. The upload screen shows this notice before the student sends an image: "Your screenshot is sent to Anthropic to read your analytics. Anthropic keeps it for up to 30 days. DrillMap does not store it. Crop out anything you do not want to share."
34. DrillMap accepts Anthropic's 30-day retention. Zero data retention needs a sales agreement, which does not fit DrillMap.

### Privacy page

35. The privacy page uses the [approved text](#approved-privacy-page-text). The AI disclosure page uses the [approved text](#approved-ai-disclosure-text).
36. The pages state only what is true on the day of release. Text in square brackets is filled in with the facts of that day.
37. Privacy requests go to an address used only for DrillMap. It has Google 2-Step Verification on. The owner chooses the address before launch.
38. A change that stores new data, sends data to a new provider, or changes a retention period updates the privacy page in the same change.

## Approved privacy page text

Updated on October 19, 2026 (#145) for the move to Neon ([issue 78](issue-78-database-research.md#decision)). The database line names Neon. The backup period is 14 days, as set in #144. Stage 6 built deletion replay ([issue 353](https://github.com/Jahazel/lsat-scheduler/issues/353)), so the page now states the sentence about deleting Accounts again after a restore (rule 36).

Filled on November 8, 2026 ([issue 359](https://github.com/Jahazel/lsat-scheduler/issues/359)) with the facts of the build. The [filled facts](#filled-facts) table gives each fact and its source. The page is `src/app/legal/privacy/page.tsx`.

Updated on November 10, 2026 ([issue 694](https://github.com/Jahazel/lsat-scheduler/issues/694)) for payments ([#680](https://github.com/Jahazel/lsat-scheduler/issues/680)): the Payments section, Stripe in the company list, the used free week list in the retention list, and its row surviving Account deletion.

Updated on November 10, 2026 ([issue 691](https://github.com/Jahazel/lsat-scheduler/issues/691)): admins see each student's plan status, so "Who can see your data" names it.

Updated on November 10, 2026 ([issue 686](https://github.com/Jahazel/lsat-scheduler/issues/686)) for plan choice: the Payments section names what DrillMap sends Stripe.

Updated on December 2, 2026 ([issue 1089](https://github.com/Jahazel/lsat-scheduler/issues/1089)) for the free week that needs no card ([ADR 0009](../adr/0009-the-free-week-needs-no-card.md)): Stripe gets a student's details only when the student picks a plan, DrillMap no longer sends Stripe a free week end date, and the Payments section names the stored free week end date.

> **Privacy Policy**
> Last updated: December 2, 2026
>
> **What DrillMap stores**
> - Your Account: your name, your email address, your sign-in method (Google or password), and the date you last signed in. For a password, we store only a secure scramble (hash) of it, never the password itself.
> - Your study information: your study settings, approved analytics snapshots, practice test results, weekly schedules, and activity check-ins.
>
> We use this information only to make and show your weekly study schedule and your progress. We do not sell it. We do not show ads. We do not use tracking or advertising cookies. We use one cookie to keep you signed in.
>
> **Who can see your data**
> You can see your own data. The two people who run DrillMap (admins) can see every student's name, email address, weekly study time, plan status (free week, paid, retrying, or lapsed), and saved weekly schedule with its activity check-ins, for support and to check that the app works.
>
> **Your 7Sage screenshots**
> When you upload a screenshot, DrillMap sends it to Anthropic, an AI company, to read your analytics numbers. Anthropic keeps the image for up to 30 days and then deletes it. DrillMap does not store the screenshot. It stores only the numbers you review and approve. Crop out anything you do not want to share before you upload. AI does not make your schedule. Fixed rules make it from your approved numbers and settings.
>
> **Payments**
> Stripe sells your plan and takes your payment. Stripe is the seller, so your card and the other payment details you give Stripe go to Stripe, not to DrillMap. Stripe's own privacy policy covers them. Stripe gets your details only when you pick a plan. Your free week needs no card, and DrillMap sends Stripe nothing for it. When you pick a plan, DrillMap sends Stripe your email address, your Account ID, and the plan you picked. DrillMap stores the date your free week ends. For a plan, it stores only the Stripe IDs of your customer record and plan, your plan (Weekly or Monthly), its Stripe status, its dates, and whether your first charge went through. We delete these with your Account.
>
> Each email address gets one free week in 12 months. When your free week starts, we save a scrambled form (hash) of your email address and the date in the used free week list. We keep each row for 12 months, even if you delete your Account, and then delete it.
>
> **Companies that handle your data for us**
> - Vercel runs the website.
> - Neon stores the database.
> - Google handles sign-in if you choose "Continue with Google."
> - Anthropic reads screenshots, as described above.
> - Stripe sells plans and takes payments, as described above.
> - Resend sends verification, password reset, and account notices.
>
> **Security records**
> To protect your Account, we record security events, for example sign-ins, failed sign-ins, and password resets. Each record holds the time, the event, your Account ID, and the IP address of the request. It never holds your password or your screenshots. We delete these records after 90 days.
>
> **How long we keep data**
> - Your Account and study information: until you delete your Account. If you do not sign in for 2 years, we email you, and we delete your Account 30 days later.
> - Security records: 90 days.
> - Used free week list: 12 months from the day your free week starts.
>
> **Deleting your Account**
> You can delete your Account on the Account page. You must have signed in within the last 10 minutes. Deletion removes your Account, study settings, analytics snapshots, practice test results, weekly schedules, and activity check-ins. You are signed out on all devices. We keep only a short record that holds your Account ID and a scrambled form of your email. We use it for 30 days to make sure a restore from backup cannot bring your data back. If you started a free week, its row in the used free week list stays until 12 months have passed.
>
> **Backups**
> We keep daily database backups for 14 days. We use them only to recover the service after a failure. After a restore, we delete again every Account that was deleted before.
>
> **Contact**
> For questions about your data, or to ask us to delete your Account when you cannot sign in, email privacy@drillmap.xyz.

### Filled facts

Each row is a square-bracket fill or a change from the October 19 text. A later change to any of these facts updates the page and this table in the same change (rule 38), and moves the "Last updated" date.

| Fact on the page | Source |
| --- | --- |
| Last updated: December 2, 2026 | The day the no-card free week text was added (#1089). |
| Daily backups kept 14 days | Neon production setting, [issue 144 evidence](issue-144-evidence.md); confirmed on October 22, 2026 ([Stage 3 evidence](issue-148-stage3-evidence.md)). The "before backups start" sentence is removed. |
| Security records deleted after 90 days | `prune_security_log()`, run by the daily job (`src/lib/dailyCleanup.ts`). |
| Deletion list kept 30 days | `deleteOldDeletionListRows` in `src/lib/accountDeletion.ts`, run by the daily job. |
| 2-year inactive rule, deletion 30 days after the warning | `warnNextInactiveAccount` and `markWarnedInactiveAccountsDeleting` in `src/lib/accountRepository.ts`, run by the daily job; migration `0018_inactive_accounts`. |
| Accounts deleted again after a restore | The deletion replay script and runbook step ([issue 353](https://github.com/Jahazel/lsat-scheduler/issues/353)). |
| Recent sign-in within 10 minutes | `RECENT_SIGN_IN_SECONDS` in `src/lib/accountSession.ts`. |
| Privacy contact privacy@drillmap.xyz | The mailbox ticket, [issue 358](https://github.com/Jahazel/lsat-scheduler/issues/358): used only for DrillMap, 2-Step Verification on since November 8, 2026. |
| No email list line in storage, retention, or deletion | Owner decision 2 in [#348](https://github.com/Jahazel/lsat-scheduler/issues/348): the `leads` table is dropped (migration `0015_drop_leads`). |
| "Your name" in the Account line | The `accounts.name` column (`src/lib/postgresSchema.ts`). Rule 36: the page states what is stored. |
| Practice test results in storage and deletion | The `practice_test_results` table, removed by the cascade from the Student record. Rule 38. |
| Admins see name, email, weekly study time, plan status, and the saved weekly schedule with check-ins | The Admin student list and student page (`src/app/admin/`). The October text named only the weekly schedule. Plan status added for [#691](https://github.com/Jahazel/lsat-scheduler/issues/691). |
| "Continue with Google" | The Google button label (`src/components/signIn/GoogleButton.tsx`). |
| Stripe is the seller and payment processor; no card details reach DrillMap | [ADR 0007](../adr/0007-stripe-is-the-seller-of-record.md) and launch checklist J2. |
| Stripe gets nothing during the free week; when a plan is picked, DrillMap sends Stripe the email address, the Account ID, and the picked plan | The free week is DrillMap's own record and starts with no Stripe call ([ADR 0009](../adr/0009-the-free-week-needs-no-card.md), `src/lib/freeWeek.ts`). The Stripe customer and Checkout session that plan choice starts (`startCheckout` in `src/lib/stripeCheckout.ts`): the customer's `email` and `metadata[account_id]` (or the Stripe customer ID already on the billing record), `client_reference_id` and `subscription_data[metadata][account_id]` (the Account ID), and the plan's Stripe price ID. No trial end is sent. [#686](https://github.com/Jahazel/lsat-scheduler/issues/686), [#1089](https://github.com/Jahazel/lsat-scheduler/issues/1089). |
| DrillMap stores the date the free week ends, deleted with the Account | The `free_weeks` table (`src/lib/postgresSchema.ts`), removed by the cascade from the Account ([#1089](https://github.com/Jahazel/lsat-scheduler/issues/1089)). |
| Billing record holds Stripe IDs, plan, Stripe status, dates, and whether the first charge succeeded, deleted with the Account | Payments spec [#680](https://github.com/Jahazel/lsat-scheduler/issues/680), "Data", and launch checklist J2. The `billing_records` table, migration `0020_billing_records`, removed by the cascade from the Account. |
| One free week per email address in 12 months; used free week list holds an email hash and date, kept 12 months, survives Account deletion | Payments spec [#680](https://github.com/Jahazel/lsat-scheduler/issues/680), user stories 17 and 19 and "Data". The `used_free_weeks` table holds `email_hash` and `used_on` (migration `0020_billing_records`); `prune_used_free_weeks()`, run by the daily job (`src/lib/dailyCleanup.ts`), removes rows older than 12 months. [#686](https://github.com/Jahazel/lsat-scheduler/issues/686) writes the row, and so does `startFreeWeek` in `src/lib/freeWeek.ts` ([ADR 0009](../adr/0009-the-free-week-needs-no-card.md)). |

## Approved AI disclosure text

> **How DrillMap uses AI**
> DrillMap uses AI for one task only: reading the numbers in your 7Sage analytics screenshot. Anthropic's Claude model does this. You see the numbers before anything is saved, and you can correct them. If AI cannot read the screenshot, or if the monthly reading limit is reached, you can type the numbers in by hand.
>
> AI does not make your weekly schedule. Fixed rules make it from your approved numbers and study settings.
>
> Anthropic keeps each screenshot for up to 30 days and then deletes it. DrillMap does not store screenshots. See the Privacy Policy for more.

## Checks

The [launch checklist](release-gate.md#e-browser-protections-and-private-responses) holds the full text of each check. This table shows which rules each check tests.

| Check | Rules |
| --- | --- |
| [A5](release-gate.md#a-student-data-and-admin-powers) | 12 to 14 |
| E1 | 2 to 5 |
| E2 | 1 |
| E3 | 12, 13 |
| E4 | 6 to 11 |
| [F1](release-gate.md#f-deletion-privacy-errors-and-logs) | 15 to 19 |
| F3 | 20 to 24, 33 to 38 |
| F4 | 24, 30 to 32 |
| F5 | 26, 28, 29 |
| F6 | 25 to 27 |

## Not decided here

- The email provider belongs to issue 74 and the infrastructure ticket ([#77](https://github.com/Jahazel/lsat-scheduler/issues/77)).
- Backups and the database choice belong to the database research ticket ([#78](https://github.com/Jahazel/lsat-scheduler/issues/78)).
- The privacy contact address was chosen by the owner on November 8, 2026: privacy@drillmap.xyz ([issue 358](https://github.com/Jahazel/lsat-scheduler/issues/358), rule 37).
- A lawyer has not reviewed the privacy text. Issue 69 does not include legal review.

## Decisions recorded

The owner made each decision in the issue 76 discussion.

| Topic | Answer |
| --- | --- |
| SameSite | Lax. |
| Forged requests | Origin and content-type checks on every request that changes data. No CSRF token. |
| CSP | Strict, with a nonce. Report-only on the copy of the site first. Style attributes allowed (owner decision, October 28, 2026). |
| Other headers | As in rule 10. |
| Private responses | `private, no-store`. Sign-out clears the browser cache. |
| Account deletion | Mark first, then one transaction. A retry or a daily job finishes it. |
| Account data | Kept until deletion, or 2 years with no sign-in after a warning email. |
| Leads | None kept. The owner dropped the `leads` table on October 28, 2026 (rule 22). |
| Security log | A database collection, kept 90 days. |
| Logged events and fields | As in rules 26 to 28. |
| Restores | A deletion list, kept 30 days, runs again after every restore. |
| Screenshots | A notice on the upload screen. Anthropic's 30-day retention is accepted. |
| Errors | A plain message and an error code. |
| Privacy contact | privacy@drillmap.xyz, used only for DrillMap, with 2-Step Verification on (#358). |
| Privacy page upkeep | Updated in the same change as any data handling change. |
| Privacy and AI disclosure text | As approved above. |
