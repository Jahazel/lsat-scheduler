const DAY_MS = 24 * 60 * 60 * 1000;

const dateOnly = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;

const isMonday = (date) => dateOnly(date) && new Date(`${date}T00:00:00Z`).getUTCDay() === 1;

const weeksBefore = (monday, weeks) => new Date(Date.parse(`${monday}T00:00:00Z`) - weeks * 7 * DAY_MS).toISOString().slice(0, 10);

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
