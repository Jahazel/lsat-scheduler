# DrillMap

The names DrillMap uses, one sentence each. The code and its tests hold the rules and the numbers.
`src/glossaryTerms.test.ts` reads each `_Avoid_` line and fails when the app shows one, except the words it lists as having another meaning.

## Language

### Records

**Weekly schedule**:
A saved Monday–Sunday study plan for one student.
_Avoid_: schedule generation, plan template

**Schedule activity**:
One item in a weekly schedule that a student checks off, such as a drill or a practice test.
_Avoid_: task, to-do

**Activity check-in**:
A student's saved status for one schedule activity: not started or completed.
_Avoid_: activity completion record

**Analytics snapshot**:
An approved, dated record of a student's 7Sage analytics, read from screenshots or typed by hand.
_Avoid_: current analytics, analytics upload

**Practice-test result**:
An approved reading of a student's four practice-test review screenshots, one per section.
_Avoid_: PT score, test upload

**Missed question type**:
An LR question-stem type on a question the student got wrong or left unanswered in a practice-test result.
_Avoid_: weak type, error type

**Performance trend**:
The newest approved analytics snapshots combined, with the newest counting most.
_Avoid_: single-week result, lifetime average

**Adaptive weekly schedule**:
A weekly schedule shaped by the student's earlier weekly schedules, analytics, and latest practice-test result, not by what they checked off.
_Avoid_: smart schedule, AI schedule

**Scheduling policy version**:
The named version of the rules that created a weekly schedule.

**Schedule reason**:
A saved sentence that says why a weekly schedule departs from the student's normal week.
_Avoid_: explanation, rationale, note

**Legacy analytics record**:
An analytics record in the old database, saved without an approval; none exists in the new database.

### Weekly shape

**Drilling day**:
A day that is not the rest day, a practice-test day, or a practice-test review day.
_Avoid_: study day, work day

**Rest day**:
The one day in a weekly schedule kept free of schedule activities.
_Avoid_: off day

**Preferred practice-test day**:
The day of the week a student picks for their weekly practice test.
_Avoid_: PT day, test day

**Practice-test review day**:
The day after a practice test, kept only for reviewing it.
_Avoid_: Sunday review, blind review day

**Near-test week**:
A weekly schedule close enough to the goal test date to hold two practice tests.
_Avoid_: crunch week, final month

**Unscheduled day**:
A day that had already passed when the weekly schedule was created; it is not the rest day.
_Avoid_: empty day, missed day

### Student app

**This week**:
The page with the student's current weekly schedule, or the weekly upload when there is none.
_Avoid_: dashboard, current plan

**Weekly upload**:
The page where a student adds and confirms the analytics, practice test, and score that build a week.
_Avoid_: weekly check-in, analytics upload

**Week reveal**:
The last onboarding screen, which shows the student their target and their first week.
_Avoid_: summary screen, preview, results page

**Progress**:
The page that lists the student's finished weeks, read-only.
_Avoid_: history, past plans

**Official LSAT attempt**:
A real LSAT the student has taken; it gives the tutor context and does not affect the weekly schedule.
_Avoid_: past LSAT, real test

**Study settings**:
The page for the student's goal, test date, daily capacity, and other study answers.
_Avoid_: account settings, profile

**Account**:
The student's sign-in, email, and plan, not their study settings.
_Avoid_: settings

**Disabled Account**:
An Account the owner has stopped without deleting its data.
_Avoid_: banned account, locked account, suspended account

**Deleting Account**:
An Account whose student asked to delete it, while the deletion is not finished; nothing brings it back.
_Avoid_: pending deletion, soft-deleted account

**Inactive Account**:
An Account nobody has signed in to for so long that it is due for a warning and then deletion.
_Avoid_: dormant account, stale account

**Deletion list**:
The short record of deleted Accounts, kept so that a restored backup can delete them again.
_Avoid_: tombstone, deleted accounts table

**Deletion replay**:
Running the deletion list on a database restored from a backup, before the site uses it.
_Avoid_: tombstone replay, re-deletion

**Sign out of all devices**:
Ending every session of an Account at once, including the current one.
_Avoid_: sign out everywhere, global logout

**Sign-in method**:
How an Account signs in: Google or a password, never both.
_Avoid_: login type, provider, linked account

**Pending signup**:
A password signup whose email is not verified yet; it is not an Account.
_Avoid_: pending Account, unverified Account

**Recent sign-in**:
A sign-in fresh enough to allow account deletion or a password change.
_Avoid_: re-authentication, fresh login

### Plans

**Free week**:
The time a new student uses DrillMap without paying or adding a card.
_Avoid_: trial, free trial, 7 days free

**Plan**:
What a student pays for to get weekly schedules: Weekly or Monthly.
_Avoid_: subscription, tier, membership

**Paid period**:
The week or month that one plan payment covers.
_Avoid_: billing cycle, term

**Plan choice**:
The page where a student picks a plan and adds a card.
_Avoid_: paywall, upgrade screen, checkout

**First charge**:
The first payment for a plan, made when the student adds a card.
_Avoid_: trial conversion, first invoice

**Retrying**:
A student whose plan renewal failed and who still gets weekly schedules while Stripe tries the card again.
_Avoid_: past due, grace period, overdue

**Lapsed**:
A student with no paid plan and no free week left, who can read but gets no new weekly schedule; this is not an Inactive Account.
_Avoid_: inactive, expired, locked

**Plan status**:
Where a student stands with paying: No plan, Free week, Paid, Retrying, or Lapsed.
_Avoid_: subscription status, account status, billing state, user type

**End reason**:
Why a lapsed student lapsed: Free week ended, Cancelled, or Payment failed.
_Avoid_: churn reason, cancellation reason, lapse type

### Failures

**Unexpected failure**:
A server step that broke in a way the app did not plan for.
_Avoid_: error, crash

**Planned refusal**:
A "no" the app means to give, such as "Wrong password"; it has no error code.
_Avoid_: error, validation error

**Error code**:
The short code shown with an unexpected failure, which matches its entry in the security log.
_Avoid_: error ID, reference number

**Failure toast**:
The floating notice that shows an unexpected failure.
_Avoid_: error banner, error message, failure notice

### Capacity

**Daily capacity**:
The minutes a student says they can study on a given day of the week.
_Avoid_: availability, weekday capacity, weekend capacity

**Daily minimum**:
The LR or RC work every drilling day gets, even when it exceeds the daily capacity.
_Avoid_: floor, minimum drill

**Fill window**:
The range around the daily capacity that a drilling day's planned minutes must land in.
_Avoid_: fill limit, daily cap, available hours

**Day fill**:
A drilling day's planned minutes as a share of its daily capacity, which the tutor uses to compare days.
_Avoid_: utilization, load

**Capacity overage**:
The minutes by which a day's planned work exceeds its daily capacity, saved for the tutor.
_Avoid_: overflow

**Accommodation**:
A student's approved extra-time category: standard, 1.5x, or 2x.
_Avoid_: multiplier, extra time

### Drill content

**Full section**:
One complete LR or RC section done as a single schedule activity.
_Avoid_: section drill

**Starred question type**:
An LR question type the tutor ranks first for drilling.
_Avoid_: mandatory type, core type

**Drill**:
A schedule activity with a set number of LR questions, or one or two RC passages.
_Avoid_: drill block, practice set

**Paired LR drill**:
One drill across two LR question types the tutor pairs, such as Necessary and Sufficient assumption.
_Avoid_: 5+5 unit, combo drill

**Drill setup guide**:
The steps for building one drill on 7Sage.
_Avoid_: 7Sage drill guide, how to drill, tutorial

**Drilling ratio**:
The fixed proportion of LR questions to RC passages in one weekly schedule.
_Avoid_: LR/RC balance, study-time split

**Starred rotation**:
The order that brings starred question types back across weeks when one week cannot hold them all.
_Avoid_: starred cycle, rotation schedule

### Admin

**Admin**:
One of the two people who run DrillMap; an admin also has a student side for testing and never pays.
_Avoid_: tester, superuser

**Simulated date**:
The "today" an admin sets for their own student side; it never affects real students.
_Avoid_: test date, fake date, time travel

**Sample analytics snapshot**:
An analytics snapshot made up for an admin's student side; the app no longer makes one.
_Avoid_: mock analytics, fake analytics

**Schedule lab**:
The admin tab that shows the week the engine would build for any inputs, and saves nothing.
_Avoid_: sandbox, simulator, playground

**Test month**:
A month in which LSAC gives the LSAT, which a student can pick as their goal test date.
_Avoid_: test date list, LSAT date, exam date

**Walkthrough**:
The card where an admin moves their simulated date forward or starts their student side over.
_Avoid_: test controls, time machine, skip ahead
