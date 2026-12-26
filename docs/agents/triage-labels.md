# Triage labels

The triage roles use labels of the same name: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and
`wontfix`.

## Every open issue gets one ready label

Add exactly one when you create the issue. Do this even though `ready-for-agent` starts a factory run: that run is the
point of the label. Use the first row that matches.

| Issue | Ready label |
| --- | --- |
| Has sub-issues. When you add the first one, remove the parent's ready label. | none |
| Has an open question for the owner, or needs a step only a person can do | `ready-for-human` |
| A spec that tickets split into work | `ready-for-human` |
| Has the `design` label | `ready-for-human` |
| Has the `bug` label | `ready-for-agent`, next to `bug` |
| All other issues | `ready-for-agent` |

An hourly check adds `ready-for-human` to an issue that never had a ready label. The owner changes it to
`ready-for-agent` when an agent can do the work.

## Factory labels

| Label | Meaning |
| --- | --- |
| `agent:in-progress` | A worker has claimed the issue. |
| `agent:blocked` | The factory stopped; its comment says why. The owner removes the label to retry. |
| `no-visual-change` | The PR changes a screen file, but the screen looks the same. |
| `gardening:report` | One weekly gardening pass and its report. |
| `gardening:lesson` | The owner fixed an agent mistake by hand. The next pass handles it first. |
| `gardening:cleanup` | Finishes a gardening PR. The owner adds `ready-for-agent` after that PR merges. |
| `gardening:refactor-idea` | A deeper module the gardener suggests. The owner adds `ready-for-agent` to start it. |

The factory pushes only to `factory/issue-<n>-<slug>-<run>` branches. Keep your own on `issue-<n>-*`. Closing a factory PR
without a merge blocks its issue until the owner removes `agent:blocked`.
