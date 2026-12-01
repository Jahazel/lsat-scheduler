import { describe, expect, it } from "vitest";
import { DAY_ORDER, generateWeek } from "./engine";
import { mockAnalytics, mockRules, mockStudent } from "./mockData";
import {
  nextWeekOptions, performanceTrend, performanceTrendWithNewRead, snapshotsBesideNewRead, weightedTrend,
} from "./nextWeekInputs";
import type { AnalyticsSnapshot, ApprovedAnalyticsSnapshot, DayOfWeek } from "./types";

function approvedSnapshot(id: string, approvedAt: string): ApprovedAnalyticsSnapshot {
  return { ...mockAnalytics, id, approvedAt };
}

const week = (weekStartDate: string, preferredPracticeTestDay: DayOfWeek = "SATURDAY") => ({
  weekStartDate,
  schedule: generateWeek({ ...mockStudent, preferredPracticeTestDay }, { ...mockAnalytics, weekOf: weekStartDate }, mockRules, "Student"),
});

describe("nextWeekOptions", () => {
  it("carries last week's Sunday practice test into the review minutes", () => {
    const lastWeek = week("2026-09-28", "SUNDAY");
    const sundayTest = lastWeek.schedule.days.SUNDAY.activities.find((activity) => activity.kind === "PT");
    expect(sundayTest?.minutes).toBeGreaterThan(0);
    expect(nextWeekOptions({ weekOf: "2026-10-05", saved: [lastWeek] }).priorWeekPracticeTestReviewMinutes).toBe(sundayTest?.minutes);
  });

  it("carries nothing when last week's practice test was not on Sunday", () => {
    expect(nextWeekOptions({ weekOf: "2026-10-05", saved: [week("2026-09-28")] }).priorWeekPracticeTestReviewMinutes).toBeUndefined();
  });

  it("carries nothing from a Sunday test two weeks back", () => {
    expect(nextWeekOptions({ weekOf: "2026-10-05", saved: [week("2026-09-21", "SUNDAY")] }).priorWeekPracticeTestReviewMinutes).toBeUndefined();
  });

  it("uses only weeks before the planned week as history, in the order given", () => {
    const saved = [week("2026-09-28"), week("2026-10-05"), week("2026-09-21"), week("2026-10-12")];
    expect(nextWeekOptions({ weekOf: "2026-10-05", saved }).priorSchedules.map((schedule) => schedule.weekOf))
      .toEqual(["2026-09-28", "2026-09-21"]);
  });

  it("passes this week's missed question types to the engine", () => {
    expect(nextWeekOptions({ weekOf: "2026-10-05", saved: [], missedStemTypeCounts: { Strengthen: 3 } }).missedStemTypeCounts)
      .toEqual({ Strengthen: 3 });
  });
});

describe("weightedTrend", () => {
  it("weights the 3 newest reads 0.6, 0.3, and 0.1 and ignores older reads", () => {
    const read = (accuracy: number) => ({ ...mockAnalytics, lrAccuracyByType: { Evaluate: accuracy } });
    const trend = weightedTrend([read(1), read(0.5), read(0), read(0.2)], "2026-10-05");
    expect(trend.weekOf).toBe("2026-10-05");
    expect(trend.lrAccuracyByType.Evaluate).toBeCloseTo(0.75);
  });
});

describe("performanceTrend", () => {
  it("uses up to three approved snapshots with missing-row renormalization and newest priority flags", () => {
    const newest = approvedSnapshot("newest", "2026-09-14T13:00:00.000Z");
    newest.lrAccuracyByType = { Evaluate: 0.8 };
    newest.lrTopPriorityLogicTypes = ["Causal reasoning"];
    const previous = approvedSnapshot("previous", "2026-09-14T12:00:00.000Z");
    previous.lrAccuracyByType = { Evaluate: 0.2, Inference: 0.4 };
    const oldest = approvedSnapshot("oldest", "2026-09-14T11:00:00.000Z");
    oldest.lrAccuracyByType = { Inference: 0.8 };
    const excluded = approvedSnapshot("excluded", "2026-09-14T10:00:00.000Z");
    excluded.lrAccuracyByType = { Evaluate: 0 };

    const trend = performanceTrend([excluded, oldest, newest, previous], "2026-09-14").analytics;

    expect(trend.lrAccuracyByType.Evaluate).toBeCloseTo(0.6, 5);
    expect(trend.lrAccuracyByType.Inference).toBeCloseTo(0.5, 5);
    expect(trend.lrTopPriorityLogicTypes).toEqual(["Causal reasoning"]);
  });

  it("weights RC passage-type accuracy like LR and skips snapshots approved before RC analytics", () => {
    const newest = approvedSnapshot("newest", "2026-09-14T13:00:00.000Z");
    newest.rcAccuracyByType = { Law: 0.8, Art: 0.5 };
    const previous = approvedSnapshot("previous", "2026-09-14T12:00:00.000Z");
    previous.rcAccuracyByType = { Law: 0.2 };
    const oldest = approvedSnapshot("oldest", "2026-09-14T11:00:00.000Z");

    const trend = performanceTrend([oldest, newest, previous], "2026-09-14").analytics;

    expect(trend.rcAccuracyByType?.Law).toBeCloseTo(0.6, 5);
    expect(trend.rcAccuracyByType?.Art).toBeCloseTo(0.5, 5);
    expect(performanceTrend([oldest], "2026-09-14").analytics.rcAccuracyByType).toBeUndefined();
  });

  it("gives RC passages after the first 5 only to passage types in the newest snapshot", () => {
    const rcTypesFrom = (trend: AnalyticsSnapshot) => {
      const student = { ...mockStudent,
        dailyCapacityMinutes: Object.fromEntries(DAY_ORDER.map((day) => [day, 210])) as Record<DayOfWeek, number> };
      const schedule = generateWeek(student, trend, mockRules, "Student");
      return DAY_ORDER.flatMap((day) => schedule.days[day].activities)
        .flatMap((activity) => activity.kind === "RC" && !activity.isFullSection ? activity.passages : [])
        .map((passage) => passage.type);
    };
    const newest = approvedSnapshot("newest", "2026-09-14T13:00:00.000Z");
    newest.rcAccuracyByType = { Science: 0.5, Comparative: 0.6, Art: 0.7 };
    const previous = approvedSnapshot("previous", "2026-09-14T12:00:00.000Z");
    previous.rcAccuracyByType = { Law: 0.3, Humanities: 0.4 };

    expect(rcTypesFrom(performanceTrend([previous, newest], "2026-09-14").analytics).slice(0, 11)).toEqual([
      "Law", "Humanities", "Science", "Comparative", "Art",
      "Science", "Comparative", "Art", "Science", "Comparative", "Art"]);

    const newestWithoutRC = approvedSnapshot("newest", "2026-09-14T13:00:00.000Z");
    expect(rcTypesFrom(performanceTrend([previous, newestWithoutRC], "2026-09-14").analytics).slice(0, 10)).toEqual([
      "Law", "Humanities", "Art", "Science", "Comparative",
      "Law", "Humanities", "Art", "Science", "Comparative"]);
  });


  it("names the snapshots it weighed, newest first, breaking an approval-time tie by id", () => {
    const snapshots = [
      approvedSnapshot("old", "2026-09-07T12:00:00.000Z"),
      approvedSnapshot("oldest", "2026-09-01T12:00:00.000Z"),
      approvedSnapshot("tie-b", "2026-09-14T12:00:00.000Z"),
      approvedSnapshot("tie-a", "2026-09-14T12:00:00.000Z"),
    ];
    expect(performanceTrend(snapshots, "2026-09-14").sourceSnapshotIds).toEqual(["tie-a", "tie-b", "old"]);
  });
});

describe("performanceTrendWithNewRead", () => {
  it("puts the new read first and weighs it with the 2 newest approved snapshots", () => {
    const snapshot = (id: string, approvedAt: string, accuracy: number) =>
      ({ ...approvedSnapshot(id, approvedAt), lrAccuracyByType: { Evaluate: accuracy } });
    const approved = [
      snapshot("excluded", "2026-09-01T12:00:00.000Z", 1),
      snapshot("newest", "2026-09-14T12:00:00.000Z", 0.5),
      snapshot("previous", "2026-09-07T12:00:00.000Z", 0),
    ];
    const read = { ...mockAnalytics, lrAccuracyByType: { Evaluate: 1 }, lrTopPriorityLogicTypes: ["Causal reasoning" as const] };
    const trend = performanceTrendWithNewRead(read, approved, "2026-09-21");
    expect(trend.weekOf).toBe("2026-09-21");
    expect(trend.lrAccuracyByType.Evaluate).toBeCloseTo(0.75);
    expect(trend.lrTopPriorityLogicTypes).toEqual(["Causal reasoning"]);
    expect(snapshotsBesideNewRead(approved).map(({ id }) => id)).toEqual(["newest", "previous"]);
  });
});
