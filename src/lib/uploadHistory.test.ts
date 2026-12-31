import { describe, expect, it } from "vitest";
import { scoreSinceFirst, uploadHistory } from "./uploadHistory";

const snapshot = (id: string, day: string, lr: Record<string, number>, rc?: Record<string, number>, score: number | null = null) =>
  ({ id, approvedAt: `${day}T18:00:00.000Z`, lrAccuracyByType: lr, ...(rc && { rcAccuracyByType: rc }), score });

describe("uploadHistory", () => {
  it("lists uploads by month, newest first, tagging the newest and the first", () => {
    const months = uploadHistory([
      snapshot("c", "2026-11-02", { Weaken: 0.5 }),
      snapshot("a", "2026-10-19", { Weaken: 0.4 }),
      snapshot("b", "2026-10-26", { Weaken: 0.45 }),
    ], []);
    expect(months.map(({ month, uploads }) => [month, uploads.map((upload) => `${upload.label} ${upload.tag}`)])).toEqual([
      ["November 2026", ["Nov 2 – 8 Newest"]],
      ["October 2026", ["Oct 26 – Nov 1 null", "Oct 19 – 25 First upload"]],
    ]);
  });

  it.each([
    ["Friday noon", "2026-11-13T18:00:00.000Z", "Nov 9 – 15", "November 2026"],
    ["Saturday noon", "2026-11-14T18:00:00.000Z", "Nov 16 – 22", "November 2026"],
    ["Sunday evening, the next day in UTC", "2026-11-16T01:00:00.000Z", "Nov 16 – 22", "November 2026"],
    ["Friday evening, the next day in UTC", "2026-11-14T01:00:00.000Z", "Nov 9 – 15", "November 2026"],
    ["the last Saturday of a month", "2026-10-31T17:00:00.000Z", "Nov 2 – 8", "November 2026"],
  ])("puts an upload approved on %s Central in the week it counts for", (_when, approvedAt, label, month) => {
    const months = uploadHistory([{ ...snapshot("a", "2026-11-02", { Weaken: 0.5 }), approvedAt }], []);
    expect(months.map((group) => [group.month, group.uploads.map((upload) => upload.label)])).toEqual([[month, [label]]]);
  });

  it("dates the score change from the Central day of the first scored upload", () => {
    const months = uploadHistory([
      { ...snapshot("first", "2026-11-02", { Weaken: 0.5 }, undefined, 153), approvedAt: "2026-11-16T01:00:00.000Z" },
      snapshot("newest", "2026-11-21", { Weaken: 0.5 }, undefined, 159),
    ], []);
    expect(scoreSinceFirst(months)).toEqual({ change: 6, since: "Nov 15" });
  });

  it("sorts LR weakest first with the change since the upload before, and names the two that moved most", () => {
    const [{ uploads: [newest] }] = uploadHistory([
      snapshot("old", "2026-10-26", { Weaken: 0.5, Evaluate: 0.6, Inference: 0.7 }),
      snapshot("new", "2026-11-02", { Weaken: 0.62, Evaluate: 0.58, Inference: 0.7, Flaw: 0.4 }, { Law: 0.6 }),
    ], [])!;
    expect(newest!.lr.map((row) => [row.type, row.accuracy, row.change && Math.round(row.change * 100)])).toEqual([
      ["Flaw", 0.4, null], ["Evaluate", 0.58, -2], ["Weaken", 0.62, 12], ["Inference", 0.7, 0],
    ]);
    expect(newest!.movedMost.map((row) => row.type)).toEqual(["Weaken", "Evaluate"]);
    expect(newest!.rc).toEqual([{ type: "Law", accuracy: 0.6 }]);
  });

  it("gives each upload its score and the change since the last earlier upload with a score", () => {
    const [{ uploads }] = uploadHistory([
      snapshot("before-scores", "2026-11-02", { Weaken: 0.5 }),
      snapshot("first-score", "2026-11-09", { Weaken: 0.5 }, undefined, 155),
      snapshot("no-score", "2026-11-16", { Weaken: 0.5 }),
      snapshot("newest", "2026-11-23", { Weaken: 0.5 }, undefined, 159),
    ], [])!;
    expect(uploads.map((row) => [row.id, row.score, row.scoreChange])).toEqual([
      ["newest", 159, 4], ["no-score", null, null], ["first-score", 155, null], ["before-scores", null, null],
    ]);
  });

  it("shows each practice test with the upload it was confirmed with, most missed types first", () => {
    const saturday = snapshot("saturday", "2026-10-31", { Weaken: 0.5 });
    const laterSaturday = { ...snapshot("later-saturday", "2026-10-31", { Weaken: 0.5 }), approvedAt: "2026-10-31T20:00:00.000Z" };
    const [{ uploads }] = uploadHistory([saturday, laterSaturday], [
      { approvedAt: saturday.approvedAt, prepTest: 141, missed: 13, missedStemTypeCounts: { Weaken: 2, "Flaw or descriptive weakening": 4 } },
    ])!;
    expect(uploads.map((row) => [row.id, row.practiceTest])).toEqual([
      ["later-saturday", null],
      ["saturday", { prepTest: 141, missed: 13, missedTypes: [["Flaw or descriptive weakening", 4], ["Weaken", 2]] }],
    ]);
  });

  it("has no months without uploads", () => {
    expect(uploadHistory([], [])).toEqual([]);
  });
});
