# The free week needs no card

Status: accepted (owner, 2026-12-01). Replaces [A card starts the free week](0008-a-card-starts-the-free-week.md).

A new student starts the free week with no card. Onboarding ends at the Week reveal. On the last weekend of the free week, "Plan next week" opens Plan choice before the weekly upload. The student picks Weekly or Monthly there, and Stripe charges the card at once.

The owner reversed the card-first rule after the first real students all finished analytics and stopped at Plan choice. A card-first free week filters for students who already mean to pay. DrillMap has too few students for that filter to help: it first needs students who use weekly schedules.

## Considered options

- **Free week length.** Kept: the rest of the current week plus one full Monday–Sunday week. A free week of exactly 7 days ends in the middle of a weekly schedule, and DrillMap checks for a plan only when a student starts a weekly upload. The extra days cost no extra screenshot reads.
- **Save the card on the last weekend and charge on Monday.** Rejected. It keeps the held weekly schedule and the delayed charge that students fear.
- **Upload first, then pay to see the week.** Rejected. It spends a screenshot read on each student who does not pay.
- **Let a student pick a plan early in the free week.** Rejected. The charge is at once, so the student would pay for free days.

## Consequences

- The free week is DrillMap's own record. Stripe no longer runs it as a free trial, so no charge follows the free week on its own.
- A weekly upload for a week that starts after the free week ends needs a paid plan.
- The held weekly schedule is removed. No weekly schedule is saved and hidden.
- The used free week list is written when the free week starts, not when Stripe reports a card.
- A student whose free week ended without a plan is lapsed, with the reason "free week ended".
- A student whose email already used a free week still sees Plan choice as the last onboarding step.
- The landing page says "No card needed". The Terms and Privacy Policy change to match, with a new effective date.
