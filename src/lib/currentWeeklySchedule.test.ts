import { describe, expect, it } from "vitest";
import {
  currentWeekInTimezone,
  loadOrGenerateCurrentWeek,
  showsUploadReminder,
} from "./currentWeeklySchedule";
import { mockAnalytics, mockRules, mockStudent, mockStudentName } from "./mockData";
import { DAY_ORDER, generateWeek } from "./engine";
import type { ApprovedPracticeTestResult } from "./practiceTestResult";
import type { BillingRecord, PlanStatus } from "./planStatus";
import type { ApprovedAnalyticsSnapshot, PersistedWeeklySchedule } from "./types";

const monday = new Date("2026-09-14T14:00:00.000Z");

function approvedSnapshot(id: string, approvedAt: string): ApprovedAnalyticsSnapshot {
  return { ...mockAnalytics, id, approvedAt };
}

function inMemoryRepositories(snapshots: ApprovedAnalyticsSnapshot[], practiceTests: ApprovedPracticeTestResult[] = []) {
  const schedules: PersistedWeeklySchedule[] = [];
  let checkIns: { scheduleId: string; activityId: string; status: "not_started" | "completed" }[] = [];
  return {
    plan: { kind: "paid", plan: "weekly", ending: false, paidUntil: null } as PlanStatus,
    billingRecord: null as BillingRecord | null,
    schedules,
    checkIns: () => checkIns,
    setCheckIns(next: typeof checkIns) {
      checkIns = next;
    },
    snapshots: {
      listEligibleForStudent: async () => snapshots,
    },
    practiceTestResults: {
      listForStudent: async () => practiceTests,
    },
    weeklySchedules: {
      findByStudentAndWeek: async (studentId: string, weekStartDate: string) =>
        schedules.find((schedule) => schedule.studentId === studentId && schedule.weekStartDate === weekStartDate) ?? null,
      listBeforeWeek: async (studentId: string, weekStartDate: string) =>
        schedules.filter((schedule) => schedule.studentId === studentId && schedule.weekStartDate < weekStartDate),
      create: async (schedule: PersistedWeeklySchedule) => {
        const existing = schedules.find(
          (saved) => saved.studentId === schedule.studentId && saved.weekStartDate === schedule.weekStartDate
        );
        if (existing) return existing;
        schedules.push(schedule);
        return schedule;
      },
    },
    activityCheckIns: {
      listForSchedule: async (scheduleId: string) => checkIns.filter((checkIn) => checkIn.scheduleId === scheduleId),
      ensureForSchedule: async (schedule: PersistedWeeklySchedule) => {
        for (const [day, plan] of Object.entries(schedule.schedule.days)) {
          plan.activities.forEach((_, index) => {
            const activityId = `${day}:${index}`;
            if (!checkIns.some((checkIn) => checkIn.scheduleId === schedule.id && checkIn.activityId === activityId)) {
              checkIns.push({ scheduleId: schedule.id, activityId, status: "not_started" });
            }
          });
        }
      },
    },
  };
}

describe("loadOrGenerateCurrentWeek", () => {
  it("saves the current Chicago week once and returns the identical record on later visits", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z")]);
    const input = {
      studentId: "student-1",
      student: { ...mockStudent, currentScore: 149 },
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
      now: () => monday,
      ...repositories,
    };

    const first = await loadOrGenerateCurrentWeek(input);
    const second = await loadOrGenerateCurrentWeek({
      ...input,
      student: { ...mockStudent, dailyCapacityMinutes: { ...mockStudent.dailyCapacityMinutes, MONDAY: 480 } },
    });

    expect(first.kind).toBe("schedule");
    expect(second).toEqual(first);
    expect(repositories.schedules).toHaveLength(1);
    if (first.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(first.schedule.weekStartDate).toBe("2026-09-14");
    expect(first.schedule.sourceSnapshotIds).toEqual(["snapshot-1"]);
    expect(first.schedule.generationInputs.student.dailyCapacityMinutes.MONDAY).toBe(90);
    expect(first.schedule.generationInputs.student.preferredPracticeTestDay).toBe("SATURDAY");
    expect(first.schedule.generationInputs.analytics.weekOf).toBe("2026-09-14");
    expect(first.schedule.generationInputs.priorScheduleIds).toEqual([]);
    expect(first.schedule.generationInputs).not.toHaveProperty("priorWeekProgress");
    expect(first.schedule.policyVersion).toBe("adaptive-weekly-schedule-v3");
    const originalSentences = first.schedule.schedule.reasons?.map((reason) => reason.sentence);
    expect(originalSentences?.length).toBeGreaterThan(0);
    expect(second.kind === "schedule" && second.schedule.schedule.reasons?.map((reason) => reason.sentence))
      .toEqual(originalSentences);
    expect(repositories.checkIns()).toHaveLength(
      Object.values(first.schedule.schedule.days).flatMap((day) => day.activities).length
    );
    expect(repositories.checkIns().every((checkIn) => checkIn.status === "not_started")).toBe(true);
  });

  it("prepares missing check-ins without overwriting an existing activity report on a later visit", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z")]);
    const input = {
      studentId: "student-1",
      student: mockStudent,
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
      now: () => monday,
      ...repositories,
    };

    const first = await loadOrGenerateCurrentWeek(input);
    if (first.kind !== "schedule") throw new Error("Expected a saved schedule");
    repositories.setCheckIns([
      { scheduleId: first.schedule.id, activityId: "MONDAY:0", status: "completed" },
    ]);

    await expect(loadOrGenerateCurrentWeek(input)).resolves.toEqual(first);
    expect(repositories.checkIns()).toContainEqual({
      scheduleId: first.schedule.id,
      activityId: "MONDAY:0",
      status: "completed",
    });
    expect(repositories.checkIns()).toHaveLength(
      Object.values(first.schedule.schedule.days).flatMap((day) => day.activities).length
    );
  });

  it("returns an upload prerequisite when there is no eligible approved snapshot", async () => {
    const repositories = inMemoryRepositories([]);

    await expect(
      loadOrGenerateCurrentWeek({
        studentId: "student-1",
        student: mockStudent,
        studentName: mockStudentName,
        rules: mockRules,
        timezone: "America/Chicago",
        now: () => monday,
        ...repositories,
      })
    ).resolves.toEqual({ kind: "analytics_required" });
  });

  it("uses the Chicago calendar week at a UTC boundary", () => {
    expect(currentWeekInTimezone(new Date("2026-09-14T04:30:00.000Z"), "America/Chicago")).toBe("2026-09-07");
    expect(currentWeekInTimezone(new Date("2026-09-14T05:30:00.000Z"), "America/Chicago")).toBe("2026-09-14");
  });

  it("orders an unsorted repository result by approval time before weighting and saving source references", async () => {
    const oldest = approvedSnapshot("oldest", "2026-09-14T11:00:00.000Z");
    oldest.lrAccuracyByType = { Evaluate: 0 };
    const newest = approvedSnapshot("newest", "2026-09-14T13:00:00.000Z");
    newest.lrAccuracyByType = { Evaluate: 1 };
    const middle = approvedSnapshot("middle", "2026-09-14T12:00:00.000Z");
    middle.lrAccuracyByType = { Evaluate: 0.5 };
    const repositories = inMemoryRepositories([oldest, newest, middle]);

    const result = await loadOrGenerateCurrentWeek({
      studentId: "student-1",
      student: mockStudent,
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
      now: () => monday,
      ...repositories,
    });
    if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(result.schedule.sourceSnapshotIds).toEqual(["newest", "middle", "oldest"]);
    expect(result.schedule.generationInputs.analytics.lrAccuracyByType.Evaluate).toBeCloseTo(0.75, 5);
  });

  it("weights the newest three snapshots approved across weeks when this week has an approval", async () => {
    const week0 = approvedSnapshot("week-0", "2026-09-01T15:00:00.000Z");
    week0.lrAccuracyByType = { "Necessary assumption": 0 };
    const week1 = approvedSnapshot("week-1", "2026-09-08T15:00:00.000Z");
    week1.lrAccuracyByType = { "Necessary assumption": 0.4 };
    const week2 = approvedSnapshot("week-2", "2026-09-15T15:00:00.000Z");
    week2.lrAccuracyByType = { "Necessary assumption": 0.45 };
    const week3 = approvedSnapshot("week-3", "2026-09-21T15:00:00.000Z");
    week3.lrAccuracyByType = { "Necessary assumption": 0.9 };
    const repositories = inMemoryRepositories([week0, week1, week2, week3]);

    const result = await loadOrGenerateCurrentWeek({
      studentId: "student-1",
      student: mockStudent,
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
      now: () => new Date("2026-09-21T16:00:00.000Z"),
      ...repositories,
    });
    if (result.kind !== "schedule") throw new Error("Expected a saved schedule");

    expect(result.schedule.sourceSnapshotIds).toEqual(["week-3", "week-2", "week-1"]);
    expect(result.schedule.generationInputs.analytics.lrAccuracyByType["Necessary assumption"])
      .toBeCloseTo(0.715, 5);
  });

  it("requires an analytics upload approved during the new week", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("last-week", "2026-09-14T13:00:00.000Z")]);

    await expect(loadOrGenerateCurrentWeek({
      studentId: "student-1",
      student: mockStudent,
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
      now: () => new Date("2026-09-21T14:00:00.000Z"),
      ...repositories,
    })).resolves.toEqual({ kind: "analytics_required" });
  });

  it("marks past days unscheduled and records the test-day capacity overage", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-18T13:00:00.000Z")]);
    const result = await loadOrGenerateCurrentWeek({
      studentId: "student-1",
      student: { ...mockStudent, dailyCapacityMinutes: { ...mockStudent.dailyCapacityMinutes, SATURDAY: 60 } },
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
      now: () => new Date("2026-09-19T17:00:00.000Z"),
      ...repositories,
    });

    if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(result.schedule.schedule.days.FRIDAY.activities).toEqual([]);
    expect(result.schedule.schedule.days.FRIDAY.type).toBe("unscheduled");
    expect(result.schedule.schedule.days.WEDNESDAY.type).toBe("rest");
    expect(result.schedule.schedule.days.SATURDAY.totalMinutes).toBe(150);
    expect(result.schedule.schedule.days.SATURDAY.capacityOverageMinutes).toBe(90);
    expect(result.schedule.schedule.reasons).toContainEqual({
      code: "unscheduled_day", placement: { scope: "day", day: "FRIDAY" },
      sentence: "Not scheduled because this weekly schedule started Saturday.",
    });
  });

  it("leaves Monday and Tuesday unscheduled when approval arrives Thursday", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("thursday", "2026-09-17T13:00:00.000Z")]);
    const result = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: mockStudent, studentName: mockStudentName,
      rules: mockRules, timezone: "America/Chicago",
      now: () => new Date("2026-09-17T14:00:00.000Z"), ...repositories,
    });
    if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(["MONDAY", "TUESDAY"].map((day) => result.schedule.schedule.days[day as "MONDAY" | "TUESDAY"].type))
      .toEqual(["unscheduled", "unscheduled"]);
    expect(result.schedule.schedule.days.MONDAY.activities).toEqual([]);
    expect(result.schedule.schedule.days.TUESDAY.activities).toEqual([]);
    expect(result.schedule.schedule.days.THURSDAY.activities.length).toBeGreaterThan(0);
    expect(result.schedule.schedule.days.FRIDAY.activities.length).toBeGreaterThan(0);
  });

  it("counts unchecked drills in saved schedules for starred rotation", async () => {
    const repositories = inMemoryRepositories([
      approvedSnapshot("first", "2026-09-14T13:00:00.000Z"),
      approvedSnapshot("second", "2026-09-21T13:00:00.000Z"),
    ]);
    const input = {
      studentId: "student-1", student: { ...mockStudent,
        dailyCapacityMinutes: Object.fromEntries(Object.keys(mockStudent.dailyCapacityMinutes).map((day) => [day, 15])) as typeof mockStudent.dailyCapacityMinutes },
      studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
      now: () => monday, ...repositories,
    };
    const first = await loadOrGenerateCurrentWeek(input);
    if (first.kind !== "schedule") throw new Error("Expected a saved schedule");
    const skipped = Object.entries(first.schedule.schedule.days).flatMap(([day, plan]) =>
      plan.activities.flatMap((activity, index) => activity.kind === "LR"
        ? [{ scheduleId: first.schedule.id, activityId: `${day}:${index}`, status: "not_started" as const }]
        : []));
    repositories.setCheckIns([...skipped]);
    const firstTypes = new Set(skipped.map((checkIn) => {
      const [day, index] = checkIn.activityId.split(":");
      const activity = first.schedule.schedule.days[day as keyof typeof first.schedule.schedule.days].activities[Number(index)];
      return activity.kind === "LR" && !activity.isFullSection ? activity.types : [];
    }).flat());

    const second = await loadOrGenerateCurrentWeek({
      ...input, now: () => new Date("2026-09-21T14:00:00.000Z"),
    });
    if (second.kind !== "schedule") throw new Error("Expected a saved schedule");
    const firstPair = Object.values(second.schedule.schedule.days).flatMap((day) => day.activities)
      .flatMap((activity) => activity.kind === "LR" && !activity.isFullSection && activity.types.length === 2
        ? [activity.types] : [])[0];
    expect(skipped.length).toBeGreaterThan(0);
    expect(firstPair).toBeDefined();
    expect(firstTypes.has(firstPair?.[0] ?? "")).toBe(false);
  });

  it("keeps the prior week's Sunday practice-test review day despite a later preference change", async () => {
    const repositories = inMemoryRepositories([
      approvedSnapshot("first", "2026-09-14T13:00:00.000Z"),
      approvedSnapshot("second", "2026-09-21T13:00:00.000Z"),
    ]);
    const prior = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: { ...mockStudent, preferredPracticeTestDay: "SUNDAY", accommodationMultiplier: 1.5 },
      studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago", now: () => monday,
      ...repositories,
    });
    if (prior.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(prior.schedule.schedule.days.SUNDAY.type).toBe("practice_test");
    expect(prior.schedule.schedule.reasons).toContainEqual({
      code: "practice_test_review_day_next_week", placement: { scope: "day", day: "SUNDAY" },
      sentence: "The practice-test review day is next Monday in the next weekly schedule.",
    });
    expect(prior.schedule.schedule.days.MONDAY.type).toBe("drill");

    const next = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: { ...mockStudent, preferredPracticeTestDay: "SATURDAY" },
      studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
      now: () => new Date("2026-09-21T14:00:00.000Z"), ...repositories,
    });
    if (next.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(next.schedule.schedule.days.MONDAY.type).toBe("review");
    expect(next.schedule.schedule.days.MONDAY.activities).toEqual([
      { kind: "REVIEW", label: "PT Review + Blind Review", minutes: 187.5 },
    ]);
    expect(next.schedule.schedule.days.MONDAY.capacityOverageMinutes).toBe(97.5);
    expect(next.schedule.schedule.days.SATURDAY.type).toBe("practice_test");
    expect(next.schedule.schedule.reasons).toContainEqual({
      code: "review_carried_over", placement: { scope: "day", day: "MONDAY" },
      sentence: "Review for last Sunday's practice test (September 20).",
    });
    expect(next.schedule.generationInputs.priorWeekPracticeTestReviewMinutes).toBe(187.5);
    expect(next.schedule.generationInputs.priorScheduleIds).toEqual([prior.schedule.id]);
  });

  it("saves only the unscheduled reason for a passed carried-over review day", async () => {
    const repositories = inMemoryRepositories([
      approvedSnapshot("first", "2026-09-14T13:00:00.000Z"),
      approvedSnapshot("second", "2026-09-23T13:00:00.000Z"),
    ]);
    const prior = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: { ...mockStudent, preferredPracticeTestDay: "SUNDAY" },
      studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago", now: () => monday,
      ...repositories,
    });
    if (prior.kind !== "schedule") throw new Error("Expected a saved prior schedule");
    expect(prior.schedule.schedule.days.SUNDAY.type).toBe("practice_test");

    const next = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: { ...mockStudent, currentScore: 140, dailyCapacityMinutes: {
        ...mockStudent.dailyCapacityMinutes, MONDAY: 60,
      } },
      studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
      now: () => new Date("2026-09-23T14:00:00.000Z"), ...repositories,
    });
    if (next.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(next.schedule.schedule.days.MONDAY.type).toBe("unscheduled");
    expect(next.schedule.schedule.reasons?.filter((item) =>
      item.placement.scope === "day" && item.placement.day === "MONDAY")).toEqual([{
      code: "unscheduled_day", placement: { scope: "day", day: "MONDAY" },
      sentence: "Not scheduled because this weekly schedule started Wednesday.",
    }]);
    expect(next.schedule.schedule.reasons).toContainEqual({
      code: "full_section_dropped", placement: { scope: "week" },
      sentence: "No full section this week: your current score is 140, below 150.",
    });
  });

  it("does not infer a Monday practice-test review day from the current Sunday preference", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("second", "2026-09-21T13:00:00.000Z")]);
    const result = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: { ...mockStudent, preferredPracticeTestDay: "SUNDAY" },
      studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
      now: () => new Date("2026-09-21T14:00:00.000Z"), ...repositories,
    });
    if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
    expect(result.schedule.schedule.days.MONDAY.type).toBe("drill");
  });

  it("keeps a saved v1 schedule exactly as stored", async () => {
    const repositories = inMemoryRepositories([]);
    const legacySchedule = generateWeek(mockStudent, { ...mockAnalytics, weekOf: "2026-09-14" },
      mockRules, mockStudentName);
    delete legacySchedule.reasons;
    const saved: PersistedWeeklySchedule = {
      id: "old", studentId: "student-1", weekStartDate: "2026-09-14", generatedAt: monday.toISOString(),
      schedule: { ...legacySchedule, saturdayOverageMinutes: 60 },
      sourceSnapshotIds: [], generationInputs: {
        student: mockStudent, timezone: "America/Chicago", remainingDays: ["MONDAY"], analytics: mockAnalytics,
        priorWeekProgress: { source: "unavailable", skippedPlannedMinutes: 0, totalPlannedMinutes: 0,
          skipShare: 0, workloadReductionPercent: 0 },
      }, policyVersion: "adaptive-weekly-schedule-v1",
    };
    repositories.schedules.push(saved);
    expect(saved.schedule.reasons).toBeUndefined();
    const result = await loadOrGenerateCurrentWeek({
      studentId: "student-1", student: mockStudent, studentName: mockStudentName, rules: mockRules,
      timezone: "America/Chicago", now: () => monday, ...repositories,
    });
    expect(result).toEqual({ kind: "schedule", schedule: saved, nextWeek: null });
  });

  it("propagates a non-concurrency persistence failure", async () => {
    const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z")]);
    const failure = new Error("database unavailable");
    repositories.weeklySchedules.create = async () => {
      throw failure;
    };

    await expect(
      loadOrGenerateCurrentWeek({
        studentId: "student-1",
        student: mockStudent,
        studentName: mockStudentName,
        rules: mockRules,
        timezone: "America/Chicago",
        now: () => monday,
        ...repositories,
      })
    ).rejects.toThrow(failure);
  });

  it("fills next week to capacity whatever was left unchecked in the preceding week", async () => {
    const snapshots = () => [
      approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z"),
      approvedSnapshot("snapshot-2", "2026-09-21T13:00:00.000Z"),
    ];
    const skippedRepositories = inMemoryRepositories(snapshots());
    const baselineRepositories = inMemoryRepositories(snapshots());
    const commonInput = {
      studentId: "student-1",
      student: mockStudent,
      studentName: mockStudentName,
      rules: mockRules,
      timezone: "America/Chicago",
    };
    for (const repositories of [skippedRepositories, baselineRepositories]) {
      const prior = await loadOrGenerateCurrentWeek({ ...commonInput, now: () => monday, ...repositories });
      if (prior.kind !== "schedule") throw new Error("Expected a saved prior schedule");
      if (repositories === skippedRepositories) {
        repositories.setCheckIns(Object.entries(prior.schedule.schedule.days).flatMap(([day, plan]) =>
          plan.activities.map((_, index) => ({ scheduleId: prior.schedule.id, activityId: `${day}:${index}`,
            status: "not_started" as const }))));
      }
    }
    const nextWeek = (repositories: typeof skippedRepositories) => loadOrGenerateCurrentWeek({
      ...commonInput, now: () => new Date("2026-09-21T14:00:00.000Z"), ...repositories,
    });
    const skipped = await nextWeek(skippedRepositories);
    const baseline = await nextWeek(baselineRepositories);
    if (skipped.kind !== "schedule" || baseline.kind !== "schedule") throw new Error("Expected saved schedules");
    expect(skipped.schedule.schedule).toEqual(baseline.schedule.schedule);
    expect(skipped.schedule.schedule.days.MONDAY.totalMinutes)
      .toBeGreaterThanOrEqual(mockStudent.dailyCapacityMinutes.MONDAY - 10);
  });


  describe("plan check", () => {
    const load = (repositories: ReturnType<typeof inMemoryRepositories>, plan: PlanStatus, now = monday) =>
      loadOrGenerateCurrentWeek({
        studentId: "student-1",
        student: mockStudent,
        studentName: mockStudentName,
        rules: mockRules,
        timezone: "America/Chicago",
        now: () => now,
        ...repositories,
        plan,
      });

    it.each([
      ["with no plan yet", { kind: "no_plan" }],
      ["who is lapsed", { kind: "lapsed", reason: "cancelled" }],
    ] as const)("builds no weekly schedule from the onboarding snapshot for a student %s", async (_name, plan) => {
      const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z")]);

      await expect(load(repositories, plan)).resolves.toEqual({ kind: "plan_required" });
      expect(repositories.schedules).toEqual([]);
    });

    it.each([
      ["in the free week", { kind: "free_week", endsAt: new Date("2026-09-28T05:00:00.000Z") }],
      ["on an admin's student side", { kind: "admin" }],
    ] as const)("builds the first weekly schedule for a student %s", async (_name, plan) => {
      const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z")]);

      await expect(load(repositories, plan)).resolves.toMatchObject({ kind: "schedule" });
      expect(repositories.schedules).toHaveLength(1);
    });

    it("still shows a lapsed student this week's saved weekly schedule", async () => {
      const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-14T13:00:00.000Z")]);
      const saved = await load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null });

      await expect(load(repositories, { kind: "lapsed", reason: "cancelled" })).resolves.toEqual(saved);
    });

    it("keeps this week's weekly schedule and shows next week's at once after a weekend upload", async () => {
      const sunday = new Date("2026-09-20T15:00:00.000Z");
      const repositories = inMemoryRepositories([
        approvedSnapshot("monday", "2026-09-14T13:00:00.000Z"), approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z"),
      ]);

      const result = await load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, sunday);

      if (result.kind !== "schedule") throw new Error("Expected this week's schedule");
      expect(result.schedule.weekStartDate).toBe("2026-09-14");
      expect(result.nextWeek).toMatchObject({ weekStartDate: "2026-09-21", sourceSnapshotIds: ["saturday", "monday"] });
      expect(repositories.checkIns().every((checkIn) => checkIn.scheduleId === result.schedule.id)).toBe(true);
      await expect(load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, sunday)).resolves.toEqual(result);
    });

    it("opens a week built on the weekend only for a student whose plan still allows it on Monday", async () => {
      const repositories = inMemoryRepositories([
        approvedSnapshot("monday", "2026-09-14T13:00:00.000Z"), approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z"),
      ]);
      const saturday = await load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, new Date("2026-09-19T18:00:00.000Z"));
      if (saturday.kind !== "schedule" || !saturday.nextWeek) throw new Error("Expected next week built on Saturday");
      const monday = new Date("2026-09-21T14:00:00.000Z");

      await expect(load(repositories, { kind: "lapsed", reason: "cancelled" }, monday)).resolves.toEqual({ kind: "plan_required" });
      await expect(load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, monday))
        .resolves.toMatchObject({ kind: "schedule", schedule: { id: saturday.nextWeek.id } });
    });

    it("keeps a week built on the weekend open after the plan lapses mid-week, when the paid period covered its Monday", async () => {
      const repositories = inMemoryRepositories([
        approvedSnapshot("monday", "2026-09-14T13:00:00.000Z"), approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z"),
      ]);
      await load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, new Date("2026-09-19T18:00:00.000Z"));
      const billingRecord: BillingRecord = {
        plan: "weekly", stripeStatus: "canceled", paidPeriodEndsAt: new Date("2026-09-23T05:00:00.000Z"),
        renewalFailedAt: null, cancelAtPeriodEnd: false, cancellationReason: "cancellation_requested",
      };

      const thursday = await loadOrGenerateCurrentWeek({
        studentId: "student-1", student: mockStudent, studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
        now: () => new Date("2026-09-24T15:00:00.000Z"), ...repositories, plan: { kind: "lapsed", reason: "cancelled" }, billingRecord,
      });

      expect(thursday).toMatchObject({ kind: "schedule", schedule: { weekStartDate: "2026-09-21" } });
    });

    it("keeps a week built on the weekend open through Sunday after Stripe marks a retrying plan unpaid mid-week", async () => {
      const repositories = inMemoryRepositories([
        approvedSnapshot("monday", "2026-09-14T13:00:00.000Z"), approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z"),
      ]);
      const retrying: PlanStatus = { kind: "retrying", plan: "weekly", lapsesAt: new Date("2026-09-24T06:00:00.000Z") };
      const saturday = await load(repositories, retrying, new Date("2026-09-19T18:00:00.000Z"));
      if (saturday.kind !== "schedule" || !saturday.nextWeek) throw new Error("Expected next week built on Saturday");
      const billingRecord: BillingRecord = {
        plan: "weekly", stripeStatus: "unpaid", paidPeriodEndsAt: new Date("2026-09-17T05:00:00.000Z"),
        renewalFailedAt: new Date("2026-09-17T06:00:00.000Z"), cancelAtPeriodEnd: false, cancellationReason: null,
      };
      const loadAt = (now: string) => loadOrGenerateCurrentWeek({
        studentId: "student-1", student: mockStudent, studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
        now: () => new Date(now), ...repositories, plan: { kind: "lapsed", reason: "payment_failed" }, billingRecord,
      });

      await expect(loadAt("2026-09-23T15:00:00.000Z")).resolves.toMatchObject({ kind: "schedule", schedule: { id: saturday.nextWeek.id } });
      await expect(loadAt("2026-09-28T04:30:00.000Z")).resolves.toMatchObject({ kind: "schedule", schedule: { id: saturday.nextWeek.id } });
    });

    it("waits for Monday to build next week for a student whose cancelled plan ends before it", async () => {
      const repositories = inMemoryRepositories([
        approvedSnapshot("monday", "2026-09-14T13:00:00.000Z"), approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z"),
      ]);
      const billingRecord: BillingRecord = {
        plan: "weekly", stripeStatus: "active", paidPeriodEndsAt: new Date("2026-09-21T04:59:59.000Z"),
        renewalFailedAt: null, cancelAtPeriodEnd: true, cancellationReason: "cancellation_requested",
      };

      const result = await loadOrGenerateCurrentWeek({
        studentId: "student-1", student: mockStudent, studentName: mockStudentName, rules: mockRules, timezone: "America/Chicago",
        now: () => new Date("2026-09-19T18:00:00.000Z"), ...repositories, plan: { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, billingRecord,
      });

      expect(result).toMatchObject({ kind: "schedule", schedule: { weekStartDate: "2026-09-14" }, nextWeek: null });
      expect(repositories.schedules.map((schedule) => schedule.weekStartDate)).toEqual(["2026-09-14"]);
    });

    it.each([
      ["ends after next week", "2026-09-28T05:00:00.000Z", "2026-09-21"],
      ["ends on next week's Monday", "2026-09-21T05:00:00.000Z", undefined],
    ])("builds next week on the weekend for a student whose free week %s only when the free week covers it", async (_name, endsAt, nextWeekOf) => {
      const repositories = inMemoryRepositories([
        approvedSnapshot("monday", "2026-09-14T13:00:00.000Z"), approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z"),
      ]);
      const plan: PlanStatus = { kind: "free_week", endsAt: new Date(endsAt) };

      const result = await load(repositories, plan, new Date("2026-09-19T18:00:00.000Z"));

      expect(result).toMatchObject({ kind: "schedule", schedule: { weekStartDate: "2026-09-14" } });
      expect(result.kind === "schedule" ? result.nextWeek?.weekStartDate : null).toBe(nextWeekOf);
      expect(repositories.schedules.map((schedule) => schedule.weekStartDate)).toEqual(["2026-09-14", ...(nextWeekOf ? [nextWeekOf] : [])]);
    });

    it("still shows a lapsed student next week's saved weekly schedule on the upload weekend", async () => {
      const saturday = new Date("2026-09-19T17:00:00.000Z");
      const repositories = inMemoryRepositories([approvedSnapshot("snapshot-1", "2026-09-19T16:00:00.000Z")]);
      const saved = await load(repositories, { kind: "paid", plan: "weekly", ending: false, paidUntil: null }, saturday);
      expect(saved.kind).toBe("next_week_preview");

      await expect(load(repositories, { kind: "lapsed", reason: "cancelled" }, saturday)).resolves.toEqual(saved);
    });
  });

  describe("upload window", () => {
    const saturdayNoon = "2026-09-19T17:00:00.000Z";
    const load = (repositories: ReturnType<typeof inMemoryRepositories>, now: string, student = mockStudent) =>
      loadOrGenerateCurrentWeek({
        studentId: "student-1",
        student,
        studentName: mockStudentName,
        rules: mockRules,
        timezone: "America/Chicago",
        now: () => new Date(now),
        ...repositories,
      });
    const practiceTest = (id: string, approvedAt: string): ApprovedPracticeTestResult => ({
      id, approvedAt, prepTest: 158, missedStemTypeCounts: { "Flaw or descriptive weakening": 2, "Weaken": 1 },
    });
    const weekNotes = (schedule: PersistedWeeklySchedule) =>
      schedule.schedule.reasons?.filter((reason) => reason.placement.scope === "week").map((reason) => reason.sentence) ?? [];

    it("counts a Saturday upload for next week but not the current one", async () => {
      const repositories = inMemoryRepositories([approvedSnapshot("saturday", saturdayNoon)]);

      const sunday = await load(repositories, "2026-09-20T15:00:00.000Z");
      const nextWeek = await load(repositories, "2026-09-21T14:00:00.000Z");

      expect(sunday).toMatchObject({ kind: "next_week_preview", schedule: { weekStartDate: "2026-09-21" } });
      if (nextWeek.kind !== "schedule") throw new Error("Expected a saved schedule");
      expect(nextWeek.schedule.weekStartDate).toBe("2026-09-21");
      expect(nextWeek.schedule.sourceSnapshotIds).toEqual(["saturday"]);
    });

    it.each([
      ["Saturday", saturdayNoon],
      ["Sunday", "2026-09-20T15:00:00.000Z"],
    ])("previews and saves next week's full plan on %s when this week has none, then keeps it on Monday", async (_, weekendNow) => {
      const repositories = inMemoryRepositories([approvedSnapshot("saturday", saturdayNoon)]);

      const preview = await load(repositories, weekendNow);

      if (preview.kind !== "next_week_preview") throw new Error("Expected next week's preview");
      expect(preview.schedule.weekStartDate).toBe("2026-09-21");
      expect(preview.schedule.generatedAt).toBe(weekendNow);
      expect(DAY_ORDER.filter((day) => preview.schedule.schedule.days[day].type === "unscheduled")).toEqual([]);
      expect(preview.schedule.generationInputs.remainingDays).toEqual(DAY_ORDER);
      expect(repositories.schedules).toEqual([preview.schedule]);
      expect(repositories.checkIns()).toEqual([]);
      await expect(load(repositories, "2026-09-20T20:00:00.000Z")).resolves.toEqual(preview);

      const monday = await load(repositories, "2026-09-21T14:00:00.000Z", { ...mockStudent, currentScore: 170 });

      expect(monday).toEqual({ kind: "schedule", schedule: preview.schedule, nextWeek: null });
      expect(repositories.checkIns().length).toBeGreaterThan(0);
    });

    it("asks for the weekly upload on the weekend until next week's upload is confirmed", async () => {
      await expect(load(inMemoryRepositories([]), saturdayNoon)).resolves.toEqual({ kind: "analytics_required" });
    });

    it("counts an upload from Saturday 00:00 in the schedule timezone, not from UTC midnight", async () => {
      const lateFriday = inMemoryRepositories([approvedSnapshot("friday-night", "2026-09-19T04:30:00.000Z")]);
      const earlySaturday = inMemoryRepositories([approvedSnapshot("saturday-early", "2026-09-19T05:30:00.000Z")]);

      await expect(load(lateFriday, "2026-09-21T14:00:00.000Z")).resolves.toEqual({ kind: "analytics_required" });
      await expect(load(earlySaturday, "2026-09-21T14:00:00.000Z")).resolves.toMatchObject({ kind: "schedule" });
    });

    it("still counts an upload made Monday or later for the current week", async () => {
      const repositories = inMemoryRepositories([approvedSnapshot("wednesday", "2026-09-16T15:00:00.000Z")]);

      const result = await load(repositories, "2026-09-16T16:00:00.000Z");

      expect(result).toMatchObject({ kind: "schedule", schedule: { weekStartDate: "2026-09-14", sourceSnapshotIds: ["wednesday"] } });
    });

    it("leaves a weekend upload meant for next week out of this week's trend", async () => {
      const monday = approvedSnapshot("monday", "2026-09-14T15:00:00.000Z");
      const saturday = approvedSnapshot("saturday", saturdayNoon);
      const repositories = inMemoryRepositories([monday, saturday]);

      const result = await load(repositories, "2026-09-20T15:00:00.000Z");

      expect(result).toMatchObject({ kind: "schedule", schedule: { weekStartDate: "2026-09-14", sourceSnapshotIds: ["monday"] } });
    });

    it("puts the fresh practice test's most-missed type first, with its week note, and records the result", async () => {
      const repositories = inMemoryRepositories(
        [approvedSnapshot("saturday", saturdayNoon)],
        [practiceTest("pt-158", saturdayNoon)],
      );

      const result = await load(repositories, "2026-09-21T14:00:00.000Z");

      if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
      expect(result.schedule.generationInputs.practiceTestResultId).toBe("pt-158");
      expect(weekNotes(result.schedule)).toContain(
        "Flaw or descriptive weakening comes first this week. You missed it most on your last practice test.",
      );
      const firstDrill = result.schedule.schedule.days.MONDAY.activities
        .flatMap((activity) => (activity.kind === "LR" && !activity.isFullSection ? [activity] : []))[0];
      expect(firstDrill?.types[0]).toBe("Flaw or descriptive weakening");
    });

    it("does not carry a practice test from an earlier week into this one", async () => {
      const repositories = inMemoryRepositories(
        [approvedSnapshot("saturday", saturdayNoon)],
        [practiceTest("last-week", "2026-09-17T15:00:00.000Z")],
      );

      const result = await load(repositories, "2026-09-21T14:00:00.000Z");

      if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
      expect(result.schedule.generationInputs).not.toHaveProperty("practiceTestResultId");
      expect(weekNotes(result.schedule).join(" ")).not.toContain("You missed it most");
    });

    it("plans two paired drills once the score saved on approval reaches 160", async () => {
      const pairedLines = async (currentScore: number) => {
        const result = await load(inMemoryRepositories([approvedSnapshot("saturday", saturdayNoon)]),
          "2026-09-21T14:00:00.000Z", { ...mockStudent, currentScore });
        if (result.kind !== "schedule") throw new Error("Expected a saved schedule");
        return Object.values(result.schedule.schedule.days).flatMap((day) => day.activities)
          .filter((activity) => activity.kind === "LR" && !activity.isFullSection && activity.types.length === 2).length;
      };

      expect(await pairedLines(159)).toBe(1);
      expect(await pairedLines(160)).toBe(2);
    });
  });
});

describe("showsUploadReminder", () => {
  const timezone = "America/Chicago";

  it("asks on Saturday and Sunday while next week has no upload", () => {
    expect(showsUploadReminder([], new Date("2026-09-19T05:30:00.000Z"), timezone)).toBe(true);
    expect(showsUploadReminder([], new Date("2026-09-21T04:30:00.000Z"), timezone)).toBe(true);
  });

  it("stays away from Monday to Friday", () => {
    expect(showsUploadReminder([], new Date("2026-09-19T04:30:00.000Z"), timezone)).toBe(false);
    expect(showsUploadReminder([], new Date("2026-09-21T05:30:00.000Z"), timezone)).toBe(false);
  });

  it("goes away once next week's upload is approved, but not for an upload earlier in the week", () => {
    const sunday = new Date("2026-09-20T15:00:00.000Z");
    expect(showsUploadReminder([approvedSnapshot("thursday", "2026-09-17T15:00:00.000Z")], sunday, timezone)).toBe(true);
    expect(showsUploadReminder([approvedSnapshot("saturday", "2026-09-19T17:00:00.000Z")], sunday, timezone)).toBe(false);
  });
});
