const DAY_MS = 24 * 60 * 60 * 1000;

const dateOnly = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;

export const isMonday = (date) => dateOnly(date) && new Date(`${date}T00:00:00Z`).getUTCDay() === 1;

export const weeksBefore = (monday, weeks) => new Date(Date.parse(`${monday}T00:00:00Z`) - weeks * 7 * DAY_MS).toISOString().slice(0, 10);

/** Reads `[--past-weeks <1-12>] [--held-week <Monday>]`, at least one of them. Returns null when the words do not fit. */
export function historyOptions(words) {
  const options = {};
  for (let index = 0; index < words.length; index += 2) {
    const [flag, value] = [words[index], words[index + 1]];
    if (flag === "--past-weeks" && !("pastWeeks" in options) && /^([1-9]|1[0-2])$/.test(value ?? "")) options.pastWeeks = Number(value);
    else if (flag === "--held-week" && !("heldWeek" in options) && isMonday(value ?? "")) options.heldWeek = value;
    else return null;
  }
  return Object.keys(options).length ? options : null;
}

/**
 * Copies a confirmed weekly schedule to each of the `count` Mondays before it. In every copy the first third of the
 * activities, rounded up, are done and the rest are not, so a past week reads `X of Y done` with 0 < X < Y.
 */
export function pastWeekCopies(source, count, activityIds) {
  return Array.from({ length: count }, (_, index) => {
    const weekStartDate = weeksBefore(source.weekStartDate, index + 1);
    const schedule = { ...source.schedule, weekOf: weekStartDate };
    const ids = activityIds(schedule);
    const done = Math.ceil(ids.length / 3);
    return {
      weekStartDate,
      generatedAt: new Date(new Date(source.generatedAt).getTime() - (index + 1) * 7 * DAY_MS),
      schedule,
      checkIns: ids.map((activityId, position) => ({ activityId, status: position < done ? "completed" : "not_started" })),
    };
  });
}
