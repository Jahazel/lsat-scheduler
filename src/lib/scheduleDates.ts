import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";

const localDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHEDULE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

export function dateInScheduleTimezone(at: Date) {
  const parts = localDateFormat.formatToParts(at);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const daysSinceMonday = (isoDate: string) => (new Date(`${isoDate}T00:00:00.000Z`).getUTCDay() + 6) % 7;

export const mondayOf = (isoDate: string) => addDays(isoDate, -daysSinceMonday(isoDate));

export const currentWeekOf = (now: Date) => mondayOf(dateInScheduleTimezone(now));

const SATURDAY_TO_NEXT_MONDAY_DAYS = 2;

export const uploadWeekOf = (approvedAt: Date) =>
  mondayOf(addDays(dateInScheduleTimezone(approvedAt), SATURDAY_TO_NEXT_MONDAY_DAYS));

const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: SCHEDULE_TIMEZONE, timeZoneName: "longOffset" });

function offsetMs(at: number) {
  const name = offsetFormat.formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
}

export function midnightInScheduleTimezone(isoDate: string) {
  const wall = Date.parse(`${isoDate}T00:00:00.000Z`);
  const guess = wall - offsetMs(wall);
  return new Date(wall - offsetMs(guess));
}
