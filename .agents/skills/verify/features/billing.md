# Billing states

Stripe never runs locally. `local.mjs plan` stands in for its webhook: each change rewrites the student's billing record with the webhook's own mapping, then prints the plan status the app now shows. Students run on the real clock, so the helper backdates the stored times instead of moving the clock. A seeded student starts with a paid Weekly plan.

## Reach each state

| Screen state | Commands after `seed` | What the student sees |
| --- | --- | --- |
| Retrying, the retry window's last day | `plan <email> renewal-failed --days-ago 6` | Account: `Retrying`, `Update card by <tomorrow>`, `Payment failed.` |
| Lapsed the day after the retry window | `plan <email> renewal-failed --days-ago 8` | Account: `Lapsed`, `Pick a plan`. This week: the `Pick a plan` page. |
| Unpaid: Stripe stopped retrying | `plan <email> renewal-failed --days-ago 3`, then `plan <email> unpaid` | Lapsed at once, as above. |
| Cancelled, still paid | `plan <email> cancel` | Account: `Cancelled`, `Ends <last paid day>`, `It won't renew.` |
| Ended the day after a cancel | `plan <email> cancel`, then `plan <email> cancelled-by-stripe --days-ago 1` | Lapsed. Progress's `Your plan` note: `Your plan has ended.` |
| Stripe ended the plan after failed payments | `plan <email> renewal-failed --days-ago 2`, then `plan <email> cancelled-by-stripe` | Lapsed. Progress's `Your plan` note: `Your payment didn't go through.` |
| Free week cancelled | `plan <email> end`, `plan <email> start`, then `plan <email> cancel` | Account: `Cancelled`. On the last weekend, the free-week note ends `You won't be charged.` |

`renewal-failed` and `unpaid` need a plan that has paid once. A second `renewal-failed` keeps the earlier failure time, as the webhook does; to move it, seed a new student. `unpaid` without `--days-ago` starts the unpaid period at the saved failure time. No change applies to a plan that already ended.

Progress shows the `Your plan` note for a lapsed plan. This week shows it, and the retrying note with `Update card`, only above a saved weekly schedule: confirm an upload through [This week](weekly-schedule.md) before the plan change. The Admin student list shows the `Retrying` and `Lapsed` badges; a cancelled plan keeps `Paid` or `Free week` until it ends.

## Not reachable

The free week's last weekend, Saturday uploads, and the next week's Monday need a real Saturday or Sunday: `main` has no test clock. A Customer Portal renewal of a cancelled plan, and a plan put back by `npm run resync-billing` after a restore, have no helper change. Report them as untested paths.
