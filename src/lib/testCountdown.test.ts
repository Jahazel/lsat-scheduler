import { describe, expect, it } from "vitest";
import { testCountdown, testCountdownLabel } from "./testCountdown";

const tz = "America/Chicago";
const now = new Date("2026-09-23T15:00:00.000Z");

describe("testCountdown", () => {
  it("counts whole days to a future test date", () => {
    expect(testCountdown("2026-10-05", now, tz)).toEqual({ days: 12 });
  });

  it("treats the goal test date itself, and every day after it, as passed", () => {
    expect(testCountdown("2026-09-23", now, tz)).toBeNull();
    expect(testCountdown("2026-09-22", now, tz)).toBeNull();
  });

  it("changes the day at midnight in the schedule timezone, not at midnight UTC", () => {
    expect(testCountdown("2027-01-01", new Date("2027-01-01T05:59:59.000Z"), tz)).toEqual({ days: 1 });
    expect(testCountdown("2027-01-01", new Date("2027-01-01T06:00:00.000Z"), tz)).toBeNull();
  });

  it("ignores an unparseable date", () => {
    expect(testCountdown("soon", now, tz)).toBeNull();
  });
});

describe("testCountdownLabel", () => {
  it("words each state", () => {
    expect(testCountdownLabel({ days: 12 })).toBe("12 days to test");
    expect(testCountdownLabel({ days: 1 })).toBe("1 day to test");
    expect(testCountdownLabel(null)).toBeNull();
  });
});
