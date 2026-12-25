# DrillMap

The study-planning context for LSAT students using DrillMap. It defines the records that connect a student's planned work, reported progress, and approved 7Sage analytics across weeks.

## Language

### Records

**Weekly schedule**:
A saved Monday–Sunday study plan for one student and one calendar week. It is the historical record of work assigned for that week.
_Avoid_: schedule generation, plan template

**Schedule activity**:
One individually trackable item within a weekly schedule, such as an LR drill, RC drill, paired LR drill, full section, practice test, or review session. A student checks it off when it is done.
_Avoid_: task, to-do

**Activity check-in**:
A student's latest reported status for one schedule activity: not started or completed. One check-off marks it completed, and the student may undo it later without changing the planned activity.
_Avoid_: activity completion record

**Analytics snapshot**:
An approved, dated record of a student's 7Sage analytics, read from an LR and an RC screenshot or typed by hand (`manual_entry`). Snapshots are retained so performance can be compared across weeks.
_Avoid_: current analytics, analytics upload

**Practice-test result**:
An approved reading of a student's four practice-test review screenshots, one per section. A weekly upload holds at most one.
_Avoid_: PT score, test upload

**Missed question type**:
An LR question-stem type tagged on a question the student got wrong or left unanswered in a practice-test result. A question whose result the screenshot hides counts when its section score or the student settles it as missed. The type missed most goes first in the next weekly schedule, for that week only.
_Avoid_: weak type, error type

**Performance trend**:
A recency-weighted view of up to the three most recent approved analytics snapshots. Fewer snapshots are valid for a new student; the newest snapshot has the strongest influence.
_Avoid_: single-week result, lifetime average

**Adaptive weekly schedule**:
A weekly schedule shaped by the student's earlier weekly schedules, analytics snapshots, and latest practice-test result. It accounts for performance trends and recent misses, not for which activities were checked off.
_Avoid_: smart schedule, AI schedule

**Scheduling policy version**:
The named version of the deterministic rules used to create a weekly schedule. It is retained with the schedule so historical plans remain explainable and reproducible.

**Schedule reason**:
A saved code, placement, and short sentence recording why a weekly schedule departs from the student's normal week, such as a moved rest day or a missed question type that goes first. The sentence is written when the weekly schedule is created, so a past schedule keeps its original wording.
_Avoid_: explanation, rationale, note

**Legacy analytics record**:
An analytics record in the old database without the approval provenance required for adaptive planning. Legacy analytics records belong only to that database and never exist in the new database.

### Weekly shape

**Drilling day**:
A day in a weekly schedule that is not the rest day, a practice-test day, or a practice-test review day.
_Avoid_: study day, work day

**Rest day**:
The one day in a weekly schedule the scheduling policy keeps free of schedule activities. It moves off its usual day when a practice test or practice-test review day takes that day.
_Avoid_: off day

**Preferred practice-test day**:
The day of the week a student selects for their weekly practice test. Its daily capacity must hold a full practice test at the student's accommodation; onboarding and Study settings refuse a shorter day.
_Avoid_: PT day, test day

**Practice-test review day**:
The day after a practice test, reserved only for reviewing that test. It falls in the next weekly schedule when the practice test is on Sunday.
_Avoid_: Sunday review, blind review day

**Near-test week**:
A weekly schedule close enough to the student's goal test date to hold two practice tests instead of one, each taken on LawHub.
_Avoid_: crunch week, final month

**Unscheduled day**:
A day that had already passed when a weekly schedule was created, so it holds no schedule activities. It is not the rest day.
_Avoid_: empty day, missed day

### Student app

**This week**:
The student's current weekly schedule as a checklist, or the weekly upload that creates it when none exists yet. On Saturday and Sunday it reminds the student to plan next week.
_Avoid_: dashboard, current plan

**Weekly upload**:
The page where a student adds analytics, a practice test if the week had one, and their current score, then confirms what was read. "Plan next week" is an upload confirmed from Saturday onward and counts for next week. "Plan this week" is one confirmed Monday to Friday when the week has no weekly schedule yet.
_Avoid_: weekly check-in, analytics upload

**Week reveal**:
The onboarding screen, shown after the student's profile saves, that shows their target, their week, and Monday's drills. It is the last onboarding step, and the free week starts after it. A student who skipped analytics sees their week without drills.
_Avoid_: summary screen, preview, results page

**Progress**:
The student's history across finished weeks: each past weekly schedule, newest first, opened read-in-place and read-only.
_Avoid_: history, past plans

**Official LSAT attempt**:
A real LSAT the student has taken, recorded as a score with its month and year during onboarding or later in Study settings. It gives the tutor context; the weekly schedule does not use it.
_Avoid_: past LSAT, real test

**Study settings**:
The student's study profile: goal score, goal test date, official LSAT attempts, daily capacity, preferred practice-test day and accommodation. It shows the current score but does not change it; only the weekly upload does. Changes apply to the next weekly schedule created.
_Avoid_: account settings, profile

**Account**:
The student's sign-in, email, plan, and account deletion. It does not hold study settings.
_Avoid_: settings

**Disabled Account**:
An Account the owner has stopped without deleting its data. It cannot sign in, and its open sessions stop on their next request.
_Avoid_: banned account, locked account, suspended account

**Deleting Account**:
An Account whose student asked to delete it, while the deletion is not finished. It cannot sign in, and its open sessions stop on their next request. A sign-in or the daily job finishes the deletion. Nothing returns it to a working Account.
_Avoid_: pending deletion, soft-deleted account

**Inactive Account**:
An Account with no successful sign-in for 2 years. It gets a warning email, then deletion 30 days later unless the student signs in.
_Avoid_: dormant account, stale account

**Deletion list**:
A short record of each deleted Account: its Account ID, a keyed hash of its email, and the date. It holds nothing else. Each row is deleted once it is more than 30 days old.
_Avoid_: tombstone, deleted accounts table

**Deletion replay**:
Running the deletion list again on a database restored from a backup, before the site uses it, so that a deleted Account stays deleted. It also copies the used free week list from the current database, so a deleted Account's email cannot get a second free week.
_Avoid_: tombstone replay, re-deletion

**Sign out of all devices**:
Ending every session of an Account at once, on every browser and device, including the current one. The ordinary "Sign out" ends only the current browser.
_Avoid_: sign out everywhere, global logout

**Sign-in method**:
How an Account signs in: Google or a password, never both. Admin Accounts use Google only.
_Avoid_: login type, provider, linked account

**Pending signup**:
A password signup whose email is not verified yet. It is not an Account and holds no data; using its verification link turns it into an Account.
_Avoid_: pending Account, unverified Account

**Recent sign-in**:
A sign-in within the last 10 minutes: a new Google sign-in for a Google Account, or the current password for a password Account. Account deletion and password change need one.
_Avoid_: re-authentication, fresh login

### Plans

**Free week**:
The time a new student uses DrillMap without paying: from the end of onboarding through the Sunday that closes their first full Monday–Sunday week, so 7 to 13 days. It needs no card, and no charge follows it on its own. Each email address gets one.
_Avoid_: trial, free trial, 7 days free

**Plan**:
What a student pays for to get weekly schedules: Weekly or Monthly. The student picks it on Plan choice, and it starts the moment the card is charged. Both plans give the same weekly schedules.
_Avoid_: subscription, tier, membership

**Paid period**:
The week or month that one plan payment covers. A student who cancels keeps the app until their paid period ends, with no refund for unused time.
_Avoid_: billing cycle, term

**Plan choice**:
The page where a student picks a plan and adds a card. A student in the free week sees it on the last weekend, before the weekly upload. A lapsed student sees it in place of the weekly upload. It cannot be opened earlier in the free week.
_Avoid_: paywall, upgrade screen, checkout

**First charge**:
The first payment for a plan, made the moment the student adds a card on Plan choice.
_Avoid_: trial conversion, first invoice

**Retrying**:
A student whose plan renewal failed less than 7 days ago, after their first charge succeeded. They keep getting weekly schedules while Stripe tries their card again. If the renewal still fails after 7 days, they become lapsed.
_Avoid_: past due, grace period, overdue

**Lapsed**:
A student with no paid plan and no free week left: their free week ended before they picked a plan, they cancelled and their paid period ended, or a charge still failed after 7 days. A lapsed student can sign in and read This week and Progress, but gets no new weekly schedule until they pay for a plan. It is not an Inactive Account.
_Avoid_: inactive, expired, locked

**Plan status**:
Where a student stands with paying for DrillMap. It is one of: No plan (onboarding is not finished, so no free week has started), Free week, Paid, Retrying, or Lapsed. A lapsed student also has an end reason. An admin has no plan status and shows as Admin.
_Avoid_: subscription status, account status, billing state, user type

**End reason**:
Why a lapsed student lapsed. It is one of: Free week ended (the free week ended before they picked a plan), Cancelled (they cancelled and their paid period ended), or Payment failed (a later charge still failed after 7 days). The admin sees it next to Lapsed.
_Avoid_: churn reason, cancellation reason, lapse type

### Failures

**Unexpected failure**:
A server step that broke in a way the app did not plan for. The student is told "Something went wrong. Try again."
_Avoid_: error, crash

**Planned refusal**:
A "no" the app means to give, such as "Wrong password" or a field that fails its check. It is not an unexpected failure and has no error code.
_Avoid_: error, validation error

**Error code**:
The 8-character code shown with an unexpected failure. The security log holds the same code, so the owner can find the failure from what the student reads out.
_Avoid_: error ID, reference number

**Failure toast**:
The floating notice that shows an unexpected failure over the current screen. It has an error code only when a security log entry exists.
_Avoid_: error banner, error message, failure notice

### Capacity

**Daily capacity**:
The minutes a student says they can study on a given day of the week.
_Avoid_: availability, weekday capacity, weekend capacity

**Daily minimum**:
The smallest amount of LR or RC work every drilling day receives, even when it exceeds that day's daily capacity.
_Avoid_: floor, minimum drill

**Fill window**:
The range a drilling day's planned minutes must land in: from 10 minutes under its daily capacity to 30 minutes over. Work is added while the day is below its daily capacity, and only work that keeps the day inside the window. The daily minimum and full section are always placed. Practice-test days and practice-test review days have no fill window.
_Avoid_: fill limit, daily cap, available hours

**Day fill**:
A drilling day's planned schedule-activity minutes as a share of that day's daily capacity. The tutor uses it to judge whether assigned work differs too much between days.
_Avoid_: utilization, load

**Capacity overage**:
The minutes by which a day's planned schedule activities exceed its daily capacity. It is saved on the day for the tutor; the student sees no notice for it.
_Avoid_: overflow

**Accommodation**:
A student's approved extra-time category (standard, 1.5x, or 2x), which lengthens the planned time of their schedule activities.
_Avoid_: multiplier, extra time

### Drill content

**Full section**:
One complete LR or RC section from a practice test, done as a single schedule activity.
_Avoid_: section drill

**Starred question type**:
An LR question type the tutor ranks first for drilling.
_Avoid_: mandatory type, core type

**Drill**:
A schedule activity covering a set number of LR questions of one question type (two for a paired LR drill), or one or two RC passages. It is the unit the daily minimum and the drilling ratio are counted in.
_Avoid_: drill block, practice set

**Paired LR drill**:
One drill of 10 LR questions across two question types the tutor pairs, such as Necessary and Sufficient assumption. It counts as 5 questions of each type.
_Avoid_: 5+5 unit, combo drill

**Drill setup guide**:
The step-by-step instructions for building one drill as a customized drill on 7Sage, filled in with that drill's Tags, difficulty, and count. A paired LR drill or a two-passage RC drill becomes two 7Sage drills.
_Avoid_: 7Sage drill guide, how to drill, tutorial

**Drilling ratio**:
The fixed proportion of LR to RC drilling within one weekly schedule: 10 LR questions for every RC passage. Full sections and practice tests are counted separately.
_Avoid_: LR/RC balance, study-time split

**Starred rotation**:
The order that returns starred question types across successive weekly schedules, used when one weekly schedule cannot hold a drill of every starred question type.
_Avoid_: starred cycle, rotation schedule

### Admin

**Admin**:
One of the two people who run DrillMap. An admin can view every student's saved weekly schedule without changing it, and has a student side of their own for testing how the app behaves as weeks pass. An admin never pays and never sees plan choice.
_Avoid_: tester, superuser

**Simulated date**:
The fixed "today" an admin sets for their own student side. It moves only forward and does not advance with real time, and it never affects real students or the admin's view of them. Resetting it returns the admin to the real date.
_Avoid_: test date, fake date, time travel

**Sample analytics snapshot**:
An analytics snapshot generated for an admin's student side instead of read from a 7Sage screenshot. The app no longer makes one; saved ones keep their source.
_Avoid_: mock analytics, fake analytics

**Schedule lab**:
The admin tab that shows the week the engine would build for any inputs, and the weeks after it. It saves nothing and never changes a student.
_Avoid_: sandbox, simulator, playground

**Test month**:
A month in which LSAC gives the LSAT, stored as the first of that month. An admin keeps the list; a student picks their goal test date from it.
_Avoid_: test date list, LSAT date, exam date

**Walkthrough**:
The card where an admin moves the simulated date of their own student side forward, or starts that side over.
_Avoid_: test controls, time machine, skip ahead
