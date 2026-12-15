const DAY_MS = 24 * 60 * 60 * 1000;
const COLUMNS = 7;

function dayOf(text) {
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text ? time : NaN;
}

/** Problems in the "## Notes" table of docs/security/advisory-notes.md, as launch check G1 counts them. */
export function advisoryNoteProblems(markdown, today) {
  const notes = markdown.split(/^## Notes$/m)[1] ?? "";
  const rows = notes.split("\n").filter((line) => line.startsWith("|")).slice(2);
  return rows.flatMap((row) => {
    const cells = row.split("|").slice(1, -1).map((cell) => cell.trim());
    const name = cells.slice(0, 2).join(" ");
    if (cells.length !== COLUMNS || cells.some((cell) => cell === "")) return [`${name}: fill all ${COLUMNS} columns`];
    const [date, recheck] = cells.slice(5).map(dayOf);
    if (Number.isNaN(date) || Number.isNaN(recheck)) return [`${name}: write both dates as YYYY-MM-DD`];
    if (recheck - date > 90 * DAY_MS) return [`${name}: the recheck date is more than 90 days after the date`];
    if (recheck < Date.parse(`${today}T00:00:00Z`)) return [`${name}: the recheck date has passed, so this counts as no note`];
    return [];
  });
}
