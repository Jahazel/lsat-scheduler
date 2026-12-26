# Adaptive weekly schedules, policy v3

The rules are code: `src/lib/engine.ts` with its numbers and lists in `src/lib/mockData.ts`, and one named test for each
rule in `src/lib/engine.test.ts` and `src/lib/weekShape.test.ts`. This page holds what the code cannot say.

## Who decided the rules

The tutor or the owner decides a scheduling rule. Do not change one without their answer.

- [Spec #191](https://github.com/Jahazel/lsat-scheduler/issues/191) holds the tutor's answers behind v3.
  [ADR 0004](../adr/0004-fill-drilling-days-to-a-fill-window.md) records the fill window.
- Tutor, 2026-10-27: when the newest snapshot has one RC passage type, a 2-passage drill may hold that type twice.
- Tutor, 2026-10-28: a passage type missing from 7Sage has no accuracy. 7Sage leaves a type off when the student has
  answered few of its questions or already beats their goal on it.
- Tutor, 2026-11-01 (round 8): a week's two paired LR drills share no type. A pair's day holds no other line of its types.
  A placed pair counts as the 5-question line of both types, and a pair the week cannot place gives no credit.
- Owner, 2026-11-02: when no second pair fits those rules, the week holds one paired LR drill.

## Out of scope

- No LLM creates, changes, or explains a weekly schedule. The app uses Claude only to read screenshots, and the student
  checks each reading.
- Official LSAT attempts, RC question-type tags, and logic-type tags do not affect scheduling.
- The app does not scrape 7Sage, store screenshots, read the scaled practice-test score, or backfill missed weeks. It has
  no editable policy or timezone.
