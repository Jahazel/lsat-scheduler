# DrillMap verification map

Read this index before driving the app. Each linked file defines user entry points, exact browser handles, and observable proof. The eleven areas below are the starting map, not a claim that every behavior has been tested.

## Baseline preconditions

- Launch with the parent skill's helper. Require Doctor to pass on port 3100.
- Start with an empty database and a dedicated browser tab at `http://127.0.0.1:3100`.
- Use `verify-student@example.test` for the first student. Use a different address for each additional Account. A Google Account signs in with a minted session cookie from the parent skill's `session` command, because this baseline has no Google client. A password Account can use the Log in form.
- Create fixture Accounts with the parent skill's `seed` command. It onboards them with 7Sage, current score 150, goal score 165, 90 minutes for every day but Saturday, Saturday as the preferred practice-test day with 2 h 30 (a full practice test), Standard time, and June 2027. When the change touches onboarding, seed with `--not-onboarded` and enter these answers through the UI instead. Choose a later offered date if June 2027 is no longer future. To test the weekly upload or what it saves, confirm one through the UI. For any other screen that needs a weekly schedule, `seed <run> week <email>` makes one.
- For an Admin fixture, seed with the `admin` role.

## Driving conventions

The recipes name logical browser operations. Bind them to the current harness as described in the parent skill. Use accessible roles and names. Inspect a text-only snapshot before interaction on a new screen. Use the parent skill's tested keyboard recipe for native selects, or Playwright `selectOption` in an isolated context. Wait for visible results, not a fixed delay. At narrow widths the Study settings navigation label is `Settings`. Recheck selectors from the live snapshot.

## Proof and skip reporting

Capture the action, resulting UI, and persisted records. Retain evidence through cleanup. Record each entry point exercised. A fake-extractor upload proves review, approval, and scheduling. It does not prove real screenshot reading. A direct URL does not prove navigation links. Report an unavailable browser file-input operation or missing provider credentials as an untested path. Never silently substitute a sample, API request, or different entry point.

## Features

- [Sign-up and Account](sign-up-account.md): public navigation, the Google and password Login and Signup states, email verification, password reset, consent, sign-out, and student deletion.
- [Account sessions](account-sessions.md): the current-Account check on every request, Sign out of all devices, Disabled Accounts, role changes, and session time limits.
- [Onboarding and Study settings](study-settings.md): initial study profile, daily capacity, preference editing, and persistence.
- [Analytics and This week](weekly-schedule.md): the weekly upload (screenshots and practice-test sections), snapshot review and approval, saved schedule views, activity check-ins, lapsed-plan weeks, and the daily analytics save limit.
- [Progress](progress.md): empty state, finished-week summaries, past-week details, and legacy deep links.
- [Admin](admin.md): all-student read-only views, the Test dates page, the admin top bar (tabs, phone tab bar, Admin / Student switch, avatar menu), and the Walkthrough (Simulated date and Start over).
- [Billing states](billing.md): the plan helper's renewal-failed, unpaid, cancel, and cancelled-by-stripe changes, and which change and backdated time reaches each plan screen.
- [Landing page](landing-page.md): the signed-out `/` page at 1440, 768 and 390 px, its Start free week links, Pricing, and the signed-in redirect.
- [Page motion](page-motion.md): the fades between the landing page and the sign-in pages, the logo glide, the form-only fade between sign-in pages, and Back and Forward.
- [Legal pages](legal-pages.md): the Terms, Privacy and AI disclosure pages at 1440, 768 and 390 px, signed out and signed in: the header and page tabs, section links, the On this page list and the phone section bar, copy link, the Related list, Back, and reduced motion.
- [Component looks](component-looks.md): focus rings, disabled and error looks, drop-zone and file-row states, current-tab and switch marks, crossed-off check-ins, faded past days, phone layouts of the weekly upload, and the offline failure toast that unit tests cannot see.

Public `/legal/terms`, `/legal/privacy`, and `/legal/ai-disclosure` pages remain accessible while signed out. `/legal/privacy` shows the approved text from `docs/security/issue-76-decisions.md`: ten section headings from `What DrillMap stores` to `Contact`, including `Payments`, no square brackets, and a `privacy@drillmap.xyz` link with a `mailto:` address. [Legal pages](legal-pages.md) covers their shared layout. The landing page's signup links are part of the sign-up recipe; [landing page](landing-page.md) covers its sections and widths. The app has no notification signup: the unused lead form was removed on issue 303.
