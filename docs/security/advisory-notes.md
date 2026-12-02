# Advisory notes

This file holds the unreachable notes that launch check G1 allows ([release-gate.md](release-gate.md), row G1;
[infrastructure rule 23](issue-77-decisions.md)).

An **unreachable note** is a written record that DrillMap cannot reach the bug in a package advisory. A note replaces a
fix only until its recheck date. A note past its recheck date counts as no note.

## Rules

- Add a note only when the advisory has no fix, or the fix cannot land within its G1 deadline.
- Each note names the package, the advisory ID, the reason DrillMap cannot reach the bug, the date, and a recheck date no
  more than 90 days after the date.
- On the recheck date, fix the advisory, or write a new note with a new reason and a new recheck date. Delete a note
  when its advisory is fixed.
- A note does not make GitHub skip the advisory. The `Dependency security check` job runs `npm audit --omit=dev` and
  fails on any runtime advisory, noted or not. To release with a noted runtime advisory, the owner records the
  exception in the launch checklist's accepted risks.

## Entry format

| Package | Advisory ID | Runtime or development | Severity | Reason DrillMap cannot reach the bug | Date | Recheck by |
| --- | --- | --- | --- | --- | --- | --- |
| `example-package` | `GHSA-xxxx-xxxx-xxxx` | Runtime | High | The bug is in the Windows path handler. DrillMap runs only on Linux on Vercel. | 2026-12-01 | 2027-03-01 |

The row above shows the format only. It is not a note.

## Notes

None.
