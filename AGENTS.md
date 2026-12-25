<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

- Issue, label, and domain conventions: `docs/agents/`. `docs/agents/domain.md` lists the docs that repeat a product rule; update them in the same change.
- Build screens from the `docs/design/` files that the ticket links. Open Paper only when the ticket links none.
- **Tutor rules come first.** The tutor partner's answer to a scheduling question outranks the spec, the ADRs, `src/lib/engine.ts`, and earlier owner decisions. State which older rule it replaces. When the answer is unclear, ask the owner.
