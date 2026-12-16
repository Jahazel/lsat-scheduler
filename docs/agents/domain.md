# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- `GLOSSARY.md` at the repo root.
- The ADRs in `docs/adr/` that touch the area you will work in.

## Docs that repeat product rules

These docs restate in words what the app does. When a change alters a rule below, update its doc in the same PR.

| Change | Doc to update |
| --- | --- |
| Terms or Privacy page text | `docs/security/issue-76-decisions.md`, the approved text record |
| A screen's wording, buttons, or flow | That screen's note in `.agents/skills/verify/features/` |
| A domain rule or term | `GLOSSARY.md` |
| The minimum Node.js or package version | `README.md` |
| Local setup or `scripts/` commands | `docs/postgres-foundation.md` |
| A design board, token, or design rule | `docs/design/README.md` |

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (Stripe is the seller of record), but worth reopening because…_
