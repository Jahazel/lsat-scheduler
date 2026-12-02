import { sql } from "drizzle-orm";
import type { Session } from "next-auth";
import { beforeEach, expect, it, vi } from "vitest";
import { setUpAppTestDatabase } from "./appTestDatabase";
import { countAction } from "../../src/lib/actionLimits";

const request = vi.hoisted(() => ({ session: null as Session | null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.7" }) }));
vi.mock("@/auth", () => ({ auth: async () => request.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => import("./fakeNavigation"));

import { createStudentProfile } from "../../src/app/onboarding/actions";

const database = setUpAppTestDatabase();
beforeEach(async () => {
  request.session = null;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-19T15:00:00Z"));
  await database.owner.execute(sql`truncate accounts, action_counters, used_free_weeks cascade`);
});

async function signedInStudent() {
  const account = await database.createAccountAsOwner({ email: "student@example.test", name: "Sam" });
  if (!account) throw new Error("Account fixture already exists");
  request.session = { user: { id: account.id, role: "student", email: "student@example.test", name: "Sam" }, expires: "2099-01-01" };
  return account;
}

function onboardingInput() {
  const now = new Date().toISOString();
  return {
    currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01", preferredPracticeTestDay: "SATURDAY" as const,
    accommodationMultiplier: 1 as const,
    dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 90, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 150, SUNDAY: 90 },
    officialAttempts: [],
    analyticsRows: [{ type: "Strengthen" as const, category: "regular" as const, accuracy: 0.6 }],
    analyticsApproval: {
      extraction: { source: "7sage_screenshot" as const, extractedAt: now },
      confirmation: { extractedValuesMatch: true as const, isLatestAnalytics: true as const, confirmedAt: now },
    },
  };
}

async function savedRows() {
  const students = await database.owner.execute(sql`select id from students`);
  const snapshots = await database.owner.execute(sql`select id from analytics_snapshots`);
  return { students: students.rows.length, snapshots: snapshots.rows.length };
}

async function withInsertTrigger(table: "students" | "analytics_snapshots" | "free_weeks", body: string, run: () => Promise<void>) {
  const name = sql.identifier(`onboarding_${table}_test`);
  await database.owner.execute(sql`create function ${name}() returns trigger language plpgsql security definer as
    $$ BEGIN ${sql.raw(body)} RETURN NEW; END; $$`);
  await database.owner.execute(sql`create trigger ${name} before insert on ${sql.identifier(table)}
    for each row execute function ${name}()`);
  try {
    await run();
  } finally {
    await database.owner.execute(sql`drop trigger ${name} on ${sql.identifier(table)}`);
    await database.owner.execute(sql`drop function ${name}()`);
  }
}

async function countSnapshotSaves(times: number, accountId: string) {
  const results = [];
  for (let save = 0; save < times; save += 1) results.push(await countAction("analyticsSnapshotSave", accountId, new Date()));
  return results;
}

it("two onboarding saves at the same time make one Student and one Analytics snapshot; the second goes to the dashboard", async () => {
  await signedInStudent();
  const input = onboardingInput();
  await database.owner.execute(sql`create table student_insert_attempts (at timestamptz not null default clock_timestamp())`);
  await withInsertTrigger("students", "INSERT INTO student_insert_attempts DEFAULT VALUES;", () =>
    withInsertTrigger("analytics_snapshots", "PERFORM pg_sleep(0.5);", async () => {
      const results = await Promise.allSettled([createStudentProfile(input), createStudentProfile(input)]);
      expect(results.map((result) => (result.status === "rejected" ? String(result.reason) : "saved")).sort())
        .toEqual(["Error: redirect:/dashboard", "saved"]);
    }));
  expect((await database.owner.execute(sql`select at from student_insert_attempts`)).rows).toHaveLength(2);
  expect(await savedRows()).toEqual({ students: 1, snapshots: 1 });
});

it("a failure after the Student insert leaves no Student, no Analytics snapshot, and no used save, and the student can save again", async () => {
  const account = await signedInStudent();
  const input = onboardingInput();
  await withInsertTrigger("analytics_snapshots", "RAISE EXCEPTION 'forced snapshot failure';", async () => {
    expect(await createStudentProfile(input)).toEqual({ unexpectedFailure: expect.stringMatching(/^[0-9a-f]{8}$/) });
  });
  expect(await savedRows()).toEqual({ students: 0, snapshots: 0 });

  await expect(createStudentProfile(input)).resolves.toBeUndefined();
  expect(await savedRows()).toEqual({ students: 1, snapshots: 1 });
  expect((await database.owner.execute(sql`select score from analytics_snapshots`)).rows).toEqual([{ score: 150 }]);
  expect(await countSnapshotSaves(5, account.id)).toEqual([...Array(4).fill({ allowed: true }), expect.objectContaining({ allowed: false })]);
});

const freeWeekRows = async () => (await database.owner.execute(sql`select ends_at::text from free_weeks`)).rows;
const usedFreeWeekRows = async () => (await database.owner.execute(sql`select used_on from used_free_weeks`)).rows;

it("saving the profile starts the free week and writes the used free week row, with no Stripe call", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await signedInStudent();

  await expect(createStudentProfile(onboardingInput())).resolves.toBeUndefined();

  expect(await freeWeekRows()).toEqual([{ ends_at: "2026-11-30 06:00:00+00" }]);
  expect(await usedFreeWeekRows()).toHaveLength(1);
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it("a failure at the free week start leaves no Student, no Analytics snapshot, and no used free week row", async () => {
  await signedInStudent();
  await withInsertTrigger("free_weeks", "RAISE EXCEPTION 'forced free week failure';", async () => {
    expect(await createStudentProfile(onboardingInput())).toEqual({ unexpectedFailure: expect.stringMatching(/^[0-9a-f]{8}$/) });
  });

  expect(await savedRows()).toEqual({ students: 0, snapshots: 0 });
  expect(await usedFreeWeekRows()).toEqual([]);
  expect(await freeWeekRows()).toEqual([]);
});

it("saving the profile with an email that already used a free week starts none", async () => {
  await signedInStudent();
  await createStudentProfile(onboardingInput());
  await database.owner.execute(sql`truncate accounts cascade`);
  await signedInStudent();

  await expect(createStudentProfile(onboardingInput())).resolves.toBeUndefined();

  expect(await savedRows()).toMatchObject({ students: 1 });
  expect(await freeWeekRows()).toEqual([]);
  expect(await usedFreeWeekRows()).toHaveLength(1);
});

it("a refused snapshot save limit leaves no Student and no Analytics snapshot", async () => {
  const account = await signedInStudent();
  await countSnapshotSaves(5, account.id);
  expect(await createStudentProfile(onboardingInput()))
    .toEqual({ error: "You've saved your analytics 5 times today. Try again tomorrow, after midnight Central time." });
  expect(await savedRows()).toEqual({ students: 0, snapshots: 0 });
});
