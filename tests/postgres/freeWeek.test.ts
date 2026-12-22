import { sql } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import { setUpAppTestDatabase } from "./appTestDatabase";
import { emailHash } from "../../src/lib/emailHash";
import { startMissedFreeWeek } from "../../src/lib/freeWeek";
import { createStudent } from "../../src/lib/studentRepository";
import type { Student } from "../../src/lib/types";

const database = setUpAppTestDatabase();
const realNow = new Date("2026-11-19T15:00:00Z");

beforeEach(async () => {
  await database.owner.execute(sql`truncate accounts, used_free_weeks cascade`);
});

const profile: Student = {
  currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01",
  preferredPracticeTestDay: "SATURDAY", accommodationMultiplier: 1,
  dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 60, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 90, SUNDAY: 60 },
};

async function account(name: string, role: "student" | "admin" = "student") {
  const created = await database.createAccountAsOwner({ email: `${name}@example.test`, name, role });
  if (!created) throw new Error("Account fixture already exists");
  return created.id;
}

async function studentWithoutFreeWeek(name: string) {
  const id = await account(name);
  await createStudent(id, profile, { realNow });
  await database.owner.execute(sql`truncate free_weeks, used_free_weeks`);
  return id;
}

const freeWeekEnds = async (accountId: string) =>
  (await database.owner.execute(sql`select ends_at::text from free_weeks where account_id = ${accountId}`)).rows;

it("starts a free week for a student with a profile, no plan, and an unused email", async () => {
  const id = await studentWithoutFreeWeek("fresh");
  expect(await startMissedFreeWeek(id, realNow)).toBe(true);
  expect(await freeWeekEnds(id)).toHaveLength(1);
});

it("starts none for an Account with no Student, an admin, or an Account that does not exist", async () => {
  const noStudent = await account("noprofile");
  const admin = await account("admin", "admin");
  await createStudent(admin, profile, { realNow });
  await database.owner.execute(sql`truncate free_weeks, used_free_weeks`);
  expect(await startMissedFreeWeek(noStudent, realNow)).toBe(false);
  expect(await startMissedFreeWeek(admin, realNow)).toBe(false);
  expect(await startMissedFreeWeek("00000000-0000-4000-8000-000000000000", realNow)).toBe(false);
  expect((await database.owner.execute(sql`select * from free_weeks`)).rows).toEqual([]);
});

it.each(["active", "canceled"] as const)("starts none for a student with a %s billing record", async (stripeStatus) => {
  const id = await studentWithoutFreeWeek(`paid-${stripeStatus}`);
  await database.writeBillingRecordAsOwner(id, { stripeStatus, paidPeriodEndsAt: new Date("2026-11-01T00:00:00Z") });
  expect(await startMissedFreeWeek(id, realNow)).toBe(false);
  expect(await freeWeekEnds(id)).toEqual([]);
});

it("starts no second free week, even after the first one ended", async () => {
  const id = await studentWithoutFreeWeek("ended");
  await database.owner.execute(sql`insert into free_weeks (account_id, ends_at) values (${id}, '2026-11-01T00:00:00Z')`);
  expect(await startMissedFreeWeek(id, realNow)).toBe(false);
  expect(await freeWeekEnds(id)).toEqual([{ ends_at: "2026-11-01 00:00:00+00" }]);
});

it("starts none when the email already used a free week", async () => {
  const id = await studentWithoutFreeWeek("used");
  await database.owner.execute(sql`insert into used_free_weeks (email_hash) values (${emailHash("used@example.test")})`);
  expect(await startMissedFreeWeek(id, realNow)).toBe(false);
  expect(await freeWeekEnds(id)).toEqual([]);
});
