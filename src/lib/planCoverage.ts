import type { PlanStatus } from "./planStatus";
import { dateInScheduleTimezone, midnightInScheduleTimezone } from "./scheduleDates";

export type WeekPurpose = "start_upload" | "build_next_week" | "open_built_ahead";

export function planCoversWeek(status: PlanStatus, weekOf: string, purpose: WeekPurpose): boolean {
  const startsUpload = status.kind === "free_week"
    ? weekOf < dateInScheduleTimezone(status.endsAt)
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
