# Progress

Progress lists the student's past weekly schedules as month cards and lets the student open each one. Past weeks are read-only: planned work and activity check-ins stay fixed. The current week and weeks with no weekly schedule have no row.

## Sub-features

- `progress-empty` explains that no past weeks exist and links to This week.
- `progress-list` shows one card per month of the week's Monday, newest first, with a row per past week: Monday-to-Sunday dates, a done bar, and `X of Y done`.
- `progress-detail` opens a past plan and returns to All weeks.
- `progress-deep-links` handles current-week, unknown-week, and legacy links.

## How to get to it (user POV)

- Click `Progress` in student navigation or visit `/progress`.
- Choose a week row in a month card to open `/progress?week=<saved Monday date>`.
- Old `/dashboard?historyWeek=<saved Monday date>` bookmarks redirect to the Progress detail.
- A Progress link for the current week redirects to This week.

## Driving it with browser tools

Preconditions:

- Doctor passes. Complete onboarding. For finished-week proof, confirm a weekly upload and save a weekly schedule on an Admin's student side.
- When a check needs finished weeks but does not test how a week finishes, seed them instead of repeating uploads and Monday jumps: confirm one weekly upload as a student, then run `local.mjs seed "$VERIFY_RUN_DIR" history <email> --past-weeks <n>`. Each copied week reads `X of Y done` with the counts the command prints. Add `--held-week <Monday>` to hold one of those weeks; a held week has no row and its link falls back to the overview. See [Fixture Accounts](../SKILL.md#fixture-accounts).

- Before a week finishes, click `role=link[name="Progress"]`. Require `No past weeks yet.`, `Each week shows up here after it ends.`, and `role=link[name="Go to This week →"]` with `href` `/dashboard`. Capture the empty state.
- On the Admin's student side, check off one activity on This week. Record the saved weekStartDate from inspection. Open the [Walkthrough](admin.md) and click the `Monday: New week starts · <Mmm D>` jump. Wait for `Moved to Mon, <Mmm D>.` This makes the previous saved week finished without editing stored plan records.
- Open Progress from navigation and directly from `/progress`. Require a link whose `href` is `/progress?week=` followed by the saved Monday date. Require the row to sit in the card for the month of its Monday, read the Monday-to-Sunday dates such as `Oct 12 – 18`, and show `X of Y done` matching the stored schedule and activity check-ins. Require no Avg. done, Streak, Planned, or Best week tiles and no planned hours on the row. Capture the list at 1440, 768, and 390 px widths and compare with `docs/design/research/progress/states/list-*.png`.
- Create the next current weekly schedule. After the Monday jump, This week opens the weekly upload, `Plan this week`. Upload and confirm it through [This week](weekly-schedule.md). When the first week's plan had a practice test, as with the baseline Saturday preference, the upload asks for the four section screenshots and the second statement reads `These are my latest analytics and last week's practice test.` Then reopen Progress. Require exactly one row: the finished week. The new current week has no row.
- Click that week link. Require the `Past week` pill, `N of M done`, and the heading `Week of <Mon D>`, such as `Week of Nov 2`. All seven day sections show at once; there is no day switch. With more than one finished week, the header shows `← Older week` and `Newer week →` links, and `navigation[name="Older and newer weeks"]` below the week repeats them with each week's dates and count. Click each and require the other week's heading. Compare each day's planned time, capacity, activities, and reasons with the earlier saved document. Click `role=link[name="← All weeks"]` to return to the overview.
- On `/progress?week=…`, require no `role=checkbox`. Each activity row is a list item ending `, done` or `, not done`. Click rows and press Space and Enter; require no POST request, the same rows after reload, and equal `activity_check_ins` records. For the server refusal, keep a second session on This week, move the Simulated date with the Walkthrough's Monday jump in the first, then press a row in the stale tab: the Server Action answers HTTP 200 with a failure, the row turns back to not done, and the alert reads `Something went wrong. Try again.` with `Error code <code>`. Require `Unexpected failure on /dashboard (<code>): Error` from `local.mjs logs` and no check-in change. The log names no reason; the refusal is `Only this week's check-ins can change` in `src/app/dashboard/actions.ts`.
- Slow data (#545): for several finished weeks, seed them with `seed ... history --past-weeks 3`, or repeat an upload, Confirm, and the Monday jump on the Admin's student side; four uploads give three rows. In Playwright, delay each `/progress` request that has an `rsc` header or an `_rsc=` query by about 2.5 s with `page.route`. This needs a production run (`launch --production`): `next dev` does not prefetch, so the skeleton never shows there. Click `Progress` from This week: after 150 ms the list placeholder (the shared `PagePlaceholder`, `.page-placeholder-sweep` band, no `.animate-pulse`) fades in inside the Progress wrapper, then its shapes fade out and the list's `[data-page-section]` header and month cards rise in 40 ms apart (#647). The placeholder's header band and month card have the same position and width as the loaded list's (#569). Click a week row, `← Older week`, `Newer week →`, or `← All weeks`: the old screen dims to 0.5 and slides 8 px with `aria-busy="true"` on the page area. When the page answers within 150 ms of its request (which starts once the dim ends), the new week slides in once from 0.5 and `aria-busy` is removed (#569). When it takes longer, the old screen is hidden and the matching list or week placeholder takes its place, then hands off as above, with focus on the week's `H1` (#647). Back and Forward reuse the page Next kept, so they never show a placeholder. Under reduced motion the band is hidden, the dim does not slide, and sections fade in without rising. A direct visit to `/progress?week=<saved Monday date>` shows a week-shaped placeholder instead: its header and first day card have the same position and width as the loaded week's at 390, 768, and 1440 px (#574). `next start` answers a local direct visit too fast to see it; slow the database replies, for example with a loopback proxy in front of Postgres.
- Navigate to `/dashboard?historyWeek=` followed by the saved Monday date. Require the same Progress detail. Navigate to `/progress?week=` with the current Monday date and require `/dashboard`; without a current weekly schedule, `/dashboard` continues to `/dashboard/upload`. The navigate call can report the requested URL, so read the final URL after a wait. An unknown past date falls back to the Progress overview.

## Gotchas

- The current week does not count as a finished week.
- The scheduling clock uses America/Chicago. An Admin's Simulated date applies only to their own student side.
- A stale This week tab that saves after the week has ended shows the failure alert with an error code, not the app's error page.
- The upload must qualify for the relevant week. Advancing the date can require a new upload to create the next plan.
