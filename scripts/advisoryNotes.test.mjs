import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { advisoryNoteProblems } from "./advisoryNotes.mjs";

const HEAD = "## Entry format\n\n| Package | Advisory ID | Kind | Severity | Reason | Date | Recheck by |\n| --- | --- | --- | --- | --- | --- | --- |\n| `example` | `GHSA-x` | Runtime | High | Format only. | 2020-01-01 | 2021-01-01 |\n\n## Notes\n\n";
const TABLE = "| Package | Advisory ID | Kind | Severity | Reason | Date | Recheck by |\n| --- | --- | --- | --- | --- | --- | --- |\n";
const note = (date, recheck, reason = "Linux only.") => `${HEAD}${TABLE}| \`ws\` | \`GHSA-1\` | Runtime | High | ${reason} | ${date} | ${recheck} |\n`;

it("accepts no notes and a note that is due within 90 days", () => {
  expect(advisoryNoteProblems(`${HEAD}None.\n`)).toEqual([]);
  expect(advisoryNoteProblems(note("2026-12-01", "2027-03-01"))).toEqual([]);
});

it.each([
  ["a recheck date more than 90 days out", note("2026-12-01", "2027-03-02"), "more than 90 days"],
  ["a missing reason", note("2026-12-01", "2027-01-01", ""), "fill all 7 columns"],
  ["a date that is not a date", note("Dec 1", "2027-01-01"), "YYYY-MM-DD"],
  ["a day that the month does not have", note("2026-02-30", "2026-04-01"), "YYYY-MM-DD"],
])("refuses %s", (_name, markdown, problem) => {
  expect(advisoryNoteProblems(markdown)).toEqual([expect.stringContaining(problem)]);
});

it("finds every note in the repo complete, dated, and due within 90 days", () => {
  expect(advisoryNoteProblems(readFileSync("docs/security/advisory-notes.md", "utf8"))).toEqual([]);
});
