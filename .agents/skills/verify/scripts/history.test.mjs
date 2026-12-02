import { describe, expect, it } from "vitest";
import { historyOptions, pastWeekCopies } from "./history.mjs";

describe("historyOptions", () => {
  it("reads past weeks, a held Monday, or both, in either order", () => {
    expect(historyOptions(["--past-weeks", "2"])).toEqual({ pastWeeks: 2 });
    expect(historyOptions(["--held-week", "2026-11-09"])).toEqual({ heldWeek: "2026-11-09" });
    expect(historyOptions(["--held-week", "2026-11-09", "--past-weeks", "12"])).toEqual({ pastWeeks: 12, heldWeek: "2026-11-09" });
  });

  it("refuses no option, a repeated option, a count outside 1 to 12, and a held week that is not a Monday", () => {
    for (const words of [
      [], ["--past-weeks"], ["--past-weeks", "0"], ["--past-weeks", "13"], ["--past-weeks", "two"],
      ["--past-weeks", "1", "--past-weeks", "2"], ["--held-week", "2026-11-10"], ["--held-week", "2026-02-30"],
      ["--held-week", "11/09/2026"], ["--not-onboarded"],
    ]) expect(historyOptions(words), words.join(" ")).toBeNull();
  });
});

describe("pastWeekCopies", () => {
  const source = {
    weekStartDate: "2026-11-16",
    generatedAt: new Date("2026-11-16T15:00:00Z"),
    schedule: { studentName: "amy", weekOf: "2026-11-16", days: { MONDAY: { activities: ["a", "b", "c", "d"] }, TUESDAY: { activities: ["e"] } } },
  };
  const activityIds = (schedule) => Object.entries(schedule.days).flatMap(([day, plan]) => plan.activities.map((_, index) => `${day}:${index}`));

  it("copies the week to each earlier Monday, newest first, with the week date moved", () => {
    const copies = pastWeekCopies(source, 3, activityIds);
    expect(copies.map((copy) => copy.weekStartDate)).toEqual(["2026-11-09", "2026-11-02", "2026-10-26"]);
    expect(copies.map((copy) => copy.schedule.weekOf)).toEqual(["2026-11-09", "2026-11-02", "2026-10-26"]);
    expect(copies[1].generatedAt).toEqual(new Date("2026-11-02T15:00:00Z"));
    expect(copies[0].schedule.days).toBe(source.schedule.days);
    expect(source.schedule.weekOf).toBe("2026-11-16");
  });

  it("checks off the first third of the activities, rounded up, and leaves the rest not done", () => {
    const [copy] = pastWeekCopies(source, 1, activityIds);
    expect(copy.checkIns).toEqual([
      { activityId: "MONDAY:0", status: "completed" },
      { activityId: "MONDAY:1", status: "completed" },
      { activityId: "MONDAY:2", status: "not_started" },
      { activityId: "MONDAY:3", status: "not_started" },
      { activityId: "TUESDAY:0", status: "not_started" },
    ]);
  });
});
