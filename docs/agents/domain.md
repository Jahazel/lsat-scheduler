# Domain docs

Read `GLOSSARY.md` and the ADRs in `docs/adr/` that touch your area before you explore the code.

- Name a domain concept with the glossary's term in issues, tests, and code. When the term is missing, reconsider the
  concept or note the gap for `/domain-modeling`.
- When your output contradicts an ADR, say so: _Contradicts ADR-0007 (Stripe is the seller of record), but worth
  reopening because…_

## Docs that repeat product rules

Update the doc in the same PR as the rule.

| Change | Doc |
| --- | --- |
| Terms page text | `docs/security/issue-76-decisions.md`, the approved text record |
| A screen's wording, buttons, or flow | That screen's note in `.agents/skills/verify/features/` |
| A scheduling rule | `docs/specs/adaptive-weekly-schedules.md` |
| A domain rule or term | `GLOSSARY.md` |
