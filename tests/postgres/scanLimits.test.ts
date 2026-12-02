import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { setUpAppTestDatabase } from "./appTestDatabase";
import { png, screenshotRequest } from "../../src/lib/screenshotFixtures/files";
import { getPostgresDatabase } from "../../src/lib/postgres";
import { actionCounters, freeWeeks, runningScans } from "../../src/lib/postgresSchema";
import { freeScanPlace, takeScanPlace, type ScanPlace, type ScanRefusal } from "../../src/lib/scanPlaces";

const request = vi.hoisted(() => ({ accountId: "student-a", extractor: vi.fn() }));
vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: request.accountId, role: "student" } }) }));
vi.mock("@/lib/screenshotExtractor", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/screenshotExtractor")>();
  request.extractor.mockImplementation(original.extractAnalyticsRows);
  return { ...original, extractAnalyticsRows: request.extractor };
});

import { POST } from "../../src/app/api/analytics/extract/route";
import { POST as extractPracticeTest } from "../../src/app/api/practice-test/extract/route";
import { createStudent } from "../../src/lib/studentRepository";

const database = setUpAppTestDatabase();
beforeEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  request.accountId = "student-a";
  request.extractor.mockClear();
  await database.owner.execute(sql`truncate accounts, action_counters, running_scans, scan_spending, used_free_weeks cascade`);
});
afterAll(() => {
  vi.useRealTimers();
});

const counts = async () => (await database.owner.select().from(actionCounters))
  .map(({ action, subject, count }) => ({ action, subject, count }))
  .sort((a, b) => a.action.localeCompare(b.action));

async function scanAndFinish(subject: string, at: Date) {
  const place = await takeScanPlace(subject, "analytics", at);
  if ("subject" in place) await freeScanPlace(place, null);
  return place;
}

async function scanTimes(times: number, subject: string, at: Date) {
  for (let index = 0; index < times; index += 1) expect(await scanAndFinish(subject, at)).toEqual({ subject, kind: "analytics", startedAt: at });
}

it("allows 10 scans in one Chicago day and refuses the 11th until midnight Central time, counting nothing", async () => {
  const evening = new Date("2026-10-24T23:00:00Z");
  await scanTimes(10, "student-a", evening);

  expect(await scanAndFinish("student-a", evening)).toEqual({
    refused: "daily-limit",
    message: "You've read 10 screenshots today. You can scan again tomorrow, after midnight Central time.",
    retryAt: new Date("2026-10-25T05:00:00Z"),
  });
  expect(await counts()).toEqual([
    { action: "scanInDay", subject: "student-a", count: 10 },
    { action: "scanInMonth", subject: "student-a", count: 10 },
  ]);
  expect(await scanAndFinish("student-b", evening)).toMatchObject({ subject: "student-b" });
  expect(await scanAndFinish("student-a", new Date("2026-10-25T05:00:00Z"))).toMatchObject({ subject: "student-a" });
});

it("allows 40 scans in one Chicago month and refuses the 41st until the 1st, even on a day also at its limit", async () => {
  for (const day of ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]) await scanTimes(10, "student-a", new Date(`${day}T15:00:00Z`));

  expect(await scanAndFinish("student-a", new Date("2026-10-04T16:00:00Z"))).toMatchObject({
    refused: "monthly-limit", retryAt: new Date("2026-11-01T05:00:00Z"),
  });
  const lastEvening = new Date("2026-11-01T04:59:59Z");
  expect(await scanAndFinish("student-a", lastEvening)).toEqual({
    refused: "monthly-limit",
    message: "You've read 40 screenshots this month. You can scan again on Nov 1.",
    retryAt: new Date("2026-11-01T05:00:00Z"),
  });
  expect(await scanAndFinish("student-a", new Date("2026-11-01T05:00:00Z"))).toMatchObject({ subject: "student-a" });
});

it("refuses a second scan while one runs, counts nothing for it, and allows it after the first ends", async () => {
  const at = new Date("2026-10-24T15:00:00Z");
  const first = await takeScanPlace("student-a", "analytics", at) as ScanPlace;

  expect(await takeScanPlace("student-a", "analytics", new Date("2026-10-24T15:00:10Z"))).toEqual({
    refused: "still-reading",
    message: "We're still reading your last screenshot. Wait a moment, then try this one.",
    retryAt: new Date("2026-10-24T15:02:00Z"),
  });
  expect(await counts()).toEqual([
    { action: "scanInDay", subject: "student-a", count: 1 },
    { action: "scanInMonth", subject: "student-a", count: 1 },
  ]);

  await freeScanPlace(first, null);
  expect(await takeScanPlace("student-a", "analytics", new Date("2026-10-24T15:00:20Z"))).toMatchObject({ subject: "student-a" });
});

it("frees a place 2 minutes after it started even when its scan never ended", async () => {
  await takeScanPlace("student-a", "analytics", new Date("2026-10-24T15:00:00Z"));

  expect(await takeScanPlace("student-a", "analytics", new Date("2026-10-24T15:01:59.999Z"))).toMatchObject({ refused: "still-reading" });
  expect(await takeScanPlace("student-a", "analytics", new Date("2026-10-24T15:02:00Z"))).toMatchObject({ subject: "student-a" });
  expect(await database.owner.select().from(runningScans)).toEqual([{ subject: "student-a", startedAt: new Date("2026-10-24T15:02:00Z") }]);
});

it("refuses a 6th running scan on the site until the first place frees", async () => {
  for (let index = 1; index <= 5; index += 1) await takeScanPlace(`student-${index}`, "analytics", new Date(`2026-10-24T15:00:0${index}Z`));

  expect(await takeScanPlace("student-6", "analytics", new Date("2026-10-24T15:00:30Z"))).toEqual({
    refused: "site-busy",
    message: "Many students are scanning right now. Wait a moment, then try this one.",
    retryAt: new Date("2026-10-24T15:02:01Z"),
  });
  expect(await counts()).not.toContainEqual(expect.objectContaining({ subject: "student-6" }));
  expect(await takeScanPlace("student-6", "analytics", new Date("2026-10-24T15:02:01Z"))).toMatchObject({ subject: "student-6" });
});

it("gives the last free place to exactly 1 of 6 students who start at the same time", async () => {
  const at = new Date("2026-10-24T15:00:00Z");
  for (let index = 1; index <= 4; index += 1) await takeScanPlace(`running-${index}`, "analytics", at);
  await Promise.all(Array.from({ length: 3 }, () => getPostgresDatabase().execute(sql`select 1`)));
  const results = await Promise.all(Array.from({ length: 6 }, (_, index) => takeScanPlace(`student-${index}`, "analytics", at)));

  expect(results.filter((result) => "subject" in result)).toHaveLength(1);
  expect(results.filter((result): result is ScanRefusal => "refused" in result).map(({ refused }) => refused)).toEqual(Array(5).fill("site-busy"));
  expect(await database.owner.select().from(runningScans)).toHaveLength(5);
});

it("gives one student exactly 1 place and 1 count from 6 scans at the same time", async () => {
  const at = new Date("2026-10-24T15:00:00Z");
  const results = await Promise.all(Array.from({ length: 6 }, () => takeScanPlace("student-a", "analytics", at)));

  expect(results.filter((result) => "subject" in result)).toHaveLength(1);
  expect(await counts()).toEqual([
    { action: "scanInDay", subject: "student-a", count: 1 },
    { action: "scanInMonth", subject: "student-a", count: 1 },
  ]);
});

it("lets exactly 1 of 6 scans at the same time through when the student has 1 scan left today", async () => {
  const at = new Date("2026-10-24T15:00:00Z");
  await scanTimes(9, "student-a", at);
  await Promise.all(Array.from({ length: 3 }, () => getPostgresDatabase().execute(sql`select 1`)));
  const results = await Promise.all(Array.from({ length: 6 }, () => takeScanPlace("student-a", "analytics", at)));

  expect(results.filter((result) => "subject" in result)).toHaveLength(1);
  expect(await counts()).toEqual([
    { action: "scanInDay", subject: "student-a", count: 10 },
    { action: "scanInMonth", subject: "student-a", count: 10 },
  ]);
});

it("counts each scan route call against the real clock and refuses the 11th without running the extractor", async () => {
  vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-24T15:00:00Z"));
  const scan = async () => POST(await screenshotRequest("http://localhost/api/analytics/extract", {
    image: new File([new Uint8Array(png(40, 30))], "lr.png", { type: "image/png" }),
    section: "LR",
  }));

  for (let index = 0; index < 10; index += 1) expect((await scan()).status).toBe(200);
  expect(await database.owner.select().from(runningScans)).toEqual([]);
  const refused = await scan();

  expect(refused.status).toBe(429);
  expect(refused.headers.get("Retry-After")).toBe(String(14 * 60 * 60));
  expect((await refused.json()).reason).toBe("daily-limit");
  expect(request.extractor).toHaveBeenCalledTimes(10);
});

async function scanBothRoutes() {
  const image = () => new File([new Uint8Array(png(40, 30))], "shot.png", { type: "image/png" });
  const analytics = await POST(await screenshotRequest("http://localhost/api/analytics/extract", { image: image(), section: "LR" }));
  const practiceTest = await extractPracticeTest(await screenshotRequest("http://localhost/api/practice-test/extract", { image: image() }));
  return [analytics, practiceTest];
}

async function signedInStudent(email: string, { onboarded = true } = {}) {
  const account = await database.createAccountAsOwner({ email, name: "Sam" });
  if (!account) throw new Error("Account fixture already exists");
  if (onboarded) await createStudent(account.id, {
    currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01", preferredPracticeTestDay: "SATURDAY", accommodationMultiplier: 1,
    dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 90, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 90, SUNDAY: 90 },
  });
  request.accountId = account.id;
  return account.id;
}

it.each([
  ["with no plan", null, null],
  ["whose free week ended with no plan", null, new Date("2026-10-19T05:00:00Z")],
  ["lapsed after a failed first charge", { stripeStatus: "past_due", freeWeekEndsAt: new Date("2026-10-19T05:00:00Z"), firstChargeSucceeded: false }, null],
  ["lapsed after a renewal failed for 7 days", { stripeStatus: "past_due", renewalFailedAt: new Date("2026-10-17T15:00:00Z") }, null],
] as const)("refuses a student %s on both scan routes before any scan, counting nothing", async (_name, billing, freeWeekEnded) => {
  vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-24T15:00:00Z"));
  const accountId = await signedInStudent("refused@example.test");
  if (freeWeekEnded) await database.owner.update(freeWeeks).set({ endsAt: freeWeekEnded });
  else await database.owner.delete(freeWeeks);
  if (billing) await database.writeBillingRecordAsOwner(accountId, billing);

  for (const response of await scanBothRoutes()) {
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Pick a plan to get new weekly schedules." });
  }
  expect(request.extractor).not.toHaveBeenCalled();
  expect(await counts()).toEqual([]);
  expect(await database.owner.select().from(runningScans)).toEqual([]);
});

it("lets a student in the free week or retrying scan on both routes", async () => {
  vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-24T15:00:00Z"));
  await signedInStudent("free@example.test");
  for (const response of await scanBothRoutes()) expect(response.status).toBe(200);

  const retrying = await signedInStudent("retrying@example.test");
  await database.writeBillingRecordAsOwner(retrying, { stripeStatus: "past_due", renewalFailedAt: new Date("2026-10-20T15:00:00Z") });
  for (const response of await scanBothRoutes()) expect(response.status).toBe(200);
  expect(request.extractor).toHaveBeenCalledTimes(2);
});

it("lets a student in a free week with no card scan for a week before its end, and refuses both routes from its last weekend", async () => {
  vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-24T04:59:59Z"));
  await signedInStudent("last-weekend@example.test");
  await database.owner.update(freeWeeks).set({ endsAt: new Date("2026-10-26T05:00:00Z") });
  for (const response of await scanBothRoutes()) expect(response.status).toBe(200);

  vi.setSystemTime(new Date("2026-10-24T05:00:00Z"));
  for (const response of await scanBothRoutes()) {
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Pick a plan to get new weekly schedules." });
  }
  expect(request.extractor).toHaveBeenCalledOnce();
});

it("lets onboarding's analytics scan run before plan choice, while the Account has no student yet", async () => {
  vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake");
  await signedInStudent("onboarding@example.test", { onboarded: false });

  const [analytics, practiceTest] = await scanBothRoutes();
  expect(analytics.status).toBe(200);
  expect(practiceTest.status).toBe(402);
  expect(request.extractor).toHaveBeenCalledOnce();
});
