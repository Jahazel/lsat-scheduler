import { localDateInTimezone } from "./currentWeeklySchedule";
import type { PlanStatus } from "./planStatus";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";

export type WeekPurpose = "start_upload" | "build_next_week" | "open_built_ahead";

export function planCoversWeek(status: PlanStatus, weekOf: string, purpose: WeekPurpose): boolean {
  const startsUpload = status.kind === "free_week"
    ? weekOf < localDateInTimezone(status.endsAt, SCHEDULE_TIMEZONE)
    : status.kind !== "no_plan" && status.kind !== "lapsed";
  const weekStart = midnightInScheduleTimezone(weekOf);
  switch (purpose) {
    case "start_upload":
      return startsUpload;
    case "build_next_week":
      if (!startsUpload) return false;
      if (status.kind === "retrying") return weekStart < status.lapsesAt;
      if (status.kind === "paid") return status.buildsUntil === null || weekStart < status.buildsUntil;
      return true;
    case "open_built_ahead":
      if (startsUpload) return true;
      return status.kind === "lapsed" && status.opensBuiltAheadUntil !== null && weekStart < status.opensBuiltAheadUntil;
  }
}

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
