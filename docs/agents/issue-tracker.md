# Issue tracker: GitHub

Issues and specs live as GitHub issues. Use the `gh` CLI. "Publish to the issue tracker" means create an issue. "Fetch the
ticket" means read it with its comments:
`gh issue view <n> --json number,title,body,labels,state,comments`. Plain `--comments` output drops the body.

- **Sub-issue**: `gh issue create --parent <parent>`, or `gh issue edit <parent> --add-sub-issue <child>`.
- **Blocking**: `gh api --method POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<id>`, where
  `<id>` is the blocker's database id from `gh api repos/{owner}/{repo}/issues/<n> --jq .id`, not its number.
  `issue_dependencies_summary.blocked_by` counts the open blockers.

## Linking a pull request to its issue

- The PR finishes the issue: write `Closes #<n>` in the body when you create the PR. The owner may merge at once, and an
  edit after the merge closes nothing.
- Work remains after the merge: write `Refs #<n>`, and close the issue by hand later.
- When you close an issue by hand and no commit or merged PR names it, comment `Implemented in <sha>.`

## A PR that changes screens shows a picture

The visual evidence check fails a PR that changes a screen file and has no picture. Attach screen-sized shots with
`gh pr create --attach ./shot.png`. Use the `no-visual-change` label only when the screen looks the same. The check cannot
see a server change that alters visible text; add a picture for that too.

## Pull requests as a triage surface

**PRs as a request surface: no.** `/triage` reads this flag.

## Wayfinding operations

For `/wayfinder`. The **map** is one issue labelled `wayfinder:map` with Notes, Decisions so far, and Fog.

- **Child ticket**: a sub-issue of the map labelled `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or
  `wayfinder:task`.
- **Frontier**: the map's open children with no open blocker and no assignee. The first in map order wins.
- **Claim**: assign the ticket to yourself before any other write.
- **Resolve**: comment the answer, close the ticket, then add its gist and link to the map's Decisions so far.
