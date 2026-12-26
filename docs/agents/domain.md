# Domain docs

Read `GLOSSARY.md` and the ADRs in `docs/adr/` that touch your area before you explore the code.

- Name a domain concept with the glossary's term in issues, tests, and code. When the term is missing, reconsider the
  concept or note the gap for `/domain-modeling`.
- When your output contradicts an ADR, say so: _Contradicts ADR-0007 (Stripe is the seller of record), but worth
  reopening because…_

## Docs that change with the product

Update the doc in the same PR.

| Change | Doc |
| --- | --- |
| Terms page text | `docs/security/issue-76-decisions.md`, the approved text record |
| A screen's wording, buttons, or flow | That screen's note in `.agents/skills/verify/features/` |
| A tutor or owner answer about scheduling | `docs/specs/adaptive-weekly-schedules.md` |
| A domain term | `GLOSSARY.md` |
