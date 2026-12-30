import { describe, expect, it } from "vitest";
import {
  addDays, currentWeekOf, dateInScheduleTimezone, midnightInScheduleTimezone, mondayOf, uploadWeekOf, daysSinceMonday,
} from "./scheduleDates";

const at = (iso: string) => new Date(iso);

describe("schedule dates", () => {
  it.each([
    ["2026-11-29", "2026-11-23", 6],
    ["2026-11-30", "2026-11-30", 0],
    ["2026-12-01", "2026-11-30", 1],
    ["2026-12-02", "2026-11-30", 2],
    ["2026-12-03", "2026-11-30", 3],
    ["2026-12-04", "2026-11-30", 4],
    ["2026-12-05", "2026-11-30", 5],
    ["2026-12-06", "2026-11-30", 6],
    ["2026-12-07", "2026-12-07", 0],
    ["2027-01-01", "2026-12-28", 4],
    ["2028-02-29", "2028-02-28", 1],
  ])("puts %s in the week of Monday %s", (date, monday, index) => {
    expect(mondayOf(date)).toBe(monday);
    expect(daysSinceMonday(date)).toBe(index);
  });

  it.each([
    ["2026-11-30", 1, "2026-12-01"],
    ["2026-12-01", -1, "2026-11-30"],
    ["2026-12-28", 7, "2027-01-04"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2026-03-07", 2, "2026-03-09"],
    ["2026-10-31", 2, "2026-11-02"],
    ["2026-11-16", 56, "2027-01-11"],
  ])("moves %s by %i days to %s", (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });

  it.each([
    ["in standard time", "2026-12-01T05:59:59.999Z", "2026-11-30"],
    ["in standard time", "2026-12-01T06:00:00.000Z", "2026-12-01"],
    ["in daylight time", "2026-09-14T04:59:59.999Z", "2026-09-13"],
    ["in daylight time", "2026-09-14T05:00:00.000Z", "2026-09-14"],
    ["on the day clocks go forward", "2026-03-09T04:59:59.999Z", "2026-03-08"],
    ["on the day clocks go back", "2026-11-02T05:59:59.999Z", "2026-11-01"],
  ])("changes the date at Chicago midnight %s: %s is %s", (_when, instant, date) => {
    expect(dateInScheduleTimezone(at(instant))).toBe(date);
  });

  it("starts the current week at Monday midnight in Chicago, not in UTC", () => {
    expect(currentWeekOf(at("2026-09-14T04:30:00.000Z"))).toBe("2026-09-07");
    expect(currentWeekOf(at("2026-09-14T05:30:00.000Z"))).toBe("2026-09-14");
  });

  it("counts an upload for next week from Saturday midnight in Chicago", () => {
    expect(uploadWeekOf(at("2026-10-31T04:59:59.999Z"))).toBe("2026-10-26");
    expect(uploadWeekOf(at("2026-10-31T05:00:00.000Z"))).toBe("2026-11-02");
    expect(uploadWeekOf(at("2026-11-02T05:59:59.999Z"))).toBe("2026-11-02");
    expect(uploadWeekOf(at("2026-11-02T06:00:00.000Z"))).toBe("2026-11-02");
  });

  it.each([
    ["2026-03-08", "2026-03-08T06:00:00.000Z"],
    ["2026-03-09", "2026-03-09T05:00:00.000Z"],
    ["2026-11-01", "2026-11-01T05:00:00.000Z"],
    ["2026-11-02", "2026-11-02T06:00:00.000Z"],
  ])("starts %s at %s around a clock change", (date, instant) => {
    expect(midnightInScheduleTimezone(date).toISOString()).toBe(instant);
  });
});
