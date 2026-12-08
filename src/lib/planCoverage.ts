import { localDateInTimezone } from "./currentWeeklySchedule";
import type { AccountPlan, BillingRecord } from "./planStatus";
import { SCHEDULE_TIMEZONE } from "./scheduleTimezone";
import { givesNoWeeklySchedules } from "./stripeStatus";

export type WeekPurpose = "start_upload" | "build_next_week" | "open_built_ahead";

const RETRYING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const NO_PAID_TIME = new Date(0);

function retryWindowEnd(record: BillingRecord) {
  return record.renewalFailedAt && new Date(record.renewalFailedAt.getTime() + RETRYING_DAYS * DAY_MS);
}

export function coverageEnd(record: BillingRecord): Date | null {
  if (givesNoWeeklySchedules(record.stripeStatus)) return record.paidPeriodEndsAt ?? NO_PAID_TIME;
  if (record.stripeStatus === "past_due") return retryWindowEnd(record);
  return null;
}

const latest = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : a ?? b);

export function planCoversWeek({ status, record }: AccountPlan, weekOf: string, purpose: WeekPurpose): boolean {
  const startsUpload = status.kind === "free_week"
    ? weekOf < localDateInTimezone(status.endsAt, SCHEDULE_TIMEZONE)
    : status.kind !== "no_plan" && status.kind !== "lapsed";
  const weekStart = midnightInScheduleTimezone(weekOf);
  switch (purpose) {
    case "start_upload":
      return startsUpload;
    case "build_next_week": {
      if (!startsUpload) return false;
      if (status.kind === "retrying") return weekStart < status.lapsesAt;
      if (status.kind !== "paid" || !record) return true;
      const end = record.cancelAtPeriodEnd ? record.paidPeriodEndsAt ?? NO_PAID_TIME : coverageEnd(record);
      return end === null || weekStart < end;
    }
    case "open_built_ahead": {
      if (startsUpload) return true;
      if (status.kind !== "lapsed" || !record) return false;
      const end = latest(record.paidPeriodEndsAt, retryWindowEnd(record));
      return end !== null && weekStart < end;
    }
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
