import { sql } from "drizzle-orm";
import type { Session } from "next-auth";
import { beforeEach, expect, it, vi } from "vitest";
import { setUpAppTestDatabase } from "./appTestDatabase";
import { dateInScheduleTimezone } from "../../src/lib/adminTestWorkspace";
import { emailHash } from "../../src/lib/emailHash";
import { createStudent } from "../../src/lib/studentRepository";
import type { Student } from "../../src/lib/types";

const state = vi.hoisted((): { session: Session | null } => ({ session: null }));
vi.mock("@/auth", () => ({ auth: async () => state.session }));
vi.mock("next/navigation", () => import("./fakeNavigation"));

import { enterOnboarding, enterStudentPage, enterStudentRequest } from "../../src/lib/studentEntry";

const database = setUpAppTestDatabase();
beforeEach(async () => {
  await database.owner.execute(sql`truncate accounts, used_free_weeks cascade`);
  state.session = null;
});

const profile: Student = {
  currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01",
  preferredPracticeTestDay: "SATURDAY", accommodationMultiplier: 1,
  dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 60, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 90, SUNDAY: 60 },
};

async function signIn(
  name: string,
  { role = "student", student = false, plan = false }: { role?: "student" | "admin"; student?: boolean; plan?: boolean } = {},
) {
  const account = await database.createAccountAsOwner({ email: `${name}@example.test`, name, role });
  if (!account) throw new Error("Account fixture already exists");
  if (plan) await database.writeBillingRecordAsOwner(account.id);
  if (student && !(await createStudent(account.id, profile))) throw new Error("Student fixture already exists");
  state.session = { user: { id: account.id, role, name, email: `${name}@example.test` }, expires: "2099-01-01T00:00:00.000Z" };
  return account.id;
}

it("sends a signed-out visitor to login from every entry", async () => {
  await expect(enterStudentPage({ noPlan: "onboarding" })).rejects.toThrow("redirect:/login");
  await expect(enterStudentPage({ noPlan: "allow" })).rejects.toThrow("redirect:/login");
  await expect(enterOnboarding()).rejects.toThrow("redirect:/login");
});

it("sends an Account with no Student to onboarding, whatever the plan rule", async () => {
  await signIn("newcomer", { plan: true });
  await expect(enterStudentPage({ noPlan: "onboarding" })).rejects.toThrow("redirect:/onboarding");
  await expect(enterStudentPage({ noPlan: "allow" })).rejects.toThrow("redirect:/onboarding");
});

it("sends a Student with no plan to onboarding only when the page needs a plan", async () => {
  await database.owner.execute(sql`insert into used_free_weeks (email_hash) values (${emailHash("planless@example.test")})`);
  await signIn("planless", { student: true });
  await expect(enterStudentPage({ noPlan: "onboarding" })).rejects.toThrow("redirect:/onboarding");
  const entry = await enterStudentPage({ noPlan: "allow" });
  expect(entry.plan.status.kind).toBe("no_plan");
  expect(entry.student.goalScore).toBe(165);
});

it("starts a missed free week for a Student whose email never had one", async () => {
  await signIn("missed", { student: true });
  expect((await enterStudentPage({ noPlan: "onboarding" })).plan.status.kind).toBe("free_week");
});

it("returns the signed-in Student, their plan, and the real clock", async () => {
  const accountId = await signIn("paying", { student: true, plan: true });
  const before = Date.now();
  const entry = await enterStudentPage({ noPlan: "onboarding" });
  expect(entry.session.user.id).toBe(accountId);
  expect(entry.student).toMatchObject({ currentScore: 150, goalTestDate: "2027-06-01" });
  expect(entry.plan.status.kind).not.toBe("no_plan");
  expect(entry.plan.record).toMatchObject({ plan: "weekly", stripeStatus: "active" });
  expect(entry.clock.simulated).toBe(false);
  expect(entry.clock.now.getTime()).toBeGreaterThanOrEqual(before);
});

it("gives an admin the simulated date on the student side", async () => {
  const accountId = await signIn("tester", { role: "admin", student: true, plan: true });
  await database.owner.execute(sql`update accounts set simulated_date = '2027-03-08' where id = ${accountId}`);
  const entry = await enterStudentPage({ noPlan: "onboarding" });
  expect(entry.clock.simulated).toBe(true);
  expect(dateInScheduleTimezone(entry.clock.now)).toBe("2027-03-08");
});

it("lets onboarding in before a Student exists, and returns the Student once one does", async () => {
  await signIn("starter");
  expect((await enterOnboarding()).student).toBeNull();
  await database.owner.execute(sql`truncate accounts cascade`);
  await signIn("returner", { student: true });
  expect((await enterOnboarding()).student?.currentScore).toBe(150);
});

it("answers a signed-out request with null, so each caller keeps its own refusal", async () => {
  expect(await enterStudentRequest()).toBeNull();
});

it("gives a request the Account before a Student exists", async () => {
  const accountId = await signIn("starter");
  const entry = await enterStudentRequest();
  expect(entry?.accountId).toBe(accountId);
  expect(entry?.student).toBeNull();
  expect((await entry?.plan())?.status.kind).toBe("no_plan");
  expect(await entry?.mayStartUpload()).toBe(false);
});

it("gives a request the Student, their plan, and lets a paying Student start an upload", async () => {
  await signIn("paying", { student: true, plan: true });
  const entry = await enterStudentRequest();
  expect(entry?.student).toMatchObject({ currentScore: 150 });
  expect(entry?.clock.simulated).toBe(false);
  expect((await entry?.plan())?.record).toMatchObject({ plan: "weekly", stripeStatus: "active" });
  expect(await entry?.mayStartUpload()).toBe(true);
});

it("loads the plan once per request", async () => {
  const accountId = await signIn("cached", { student: true, plan: true });
  const entry = await enterStudentRequest();
  const first = await entry?.plan();
  await database.owner.execute(sql`delete from billing_records where account_id = ${accountId}`);
  expect(await entry?.plan()).toBe(first);
  expect(await entry?.mayStartUpload()).toBe(true);
  expect(await (await enterStudentRequest())?.mayStartUpload()).toBe(false);
});

it("gives an admin's request the simulated date, and their plan always passes the gate", async () => {
  const accountId = await signIn("tester", { role: "admin", student: true });
  await database.owner.execute(sql`update accounts set simulated_date = '2027-03-08' where id = ${accountId}`);
  const entry = await enterStudentRequest();
  expect(dateInScheduleTimezone(entry?.clock.now ?? new Date())).toBe("2027-03-08");
  expect(await entry?.mayStartUpload()).toBe(true);
});

it("refuses every upload from an Account with no plan, except a lab read and onboarding's analytics read", async () => {
  await signIn("starter");
  const starter = await enterStudentRequest();
  expect(await starter?.uploadRefusal("weekly_upload")).toBe("Pick a plan to get new weekly schedules.");
  expect(await starter?.uploadRefusal("practice_test_read")).toBe("Pick a plan to get new weekly schedules.");
  expect(await starter?.uploadRefusal("analytics_read")).toBeNull();
  expect(await starter?.uploadRefusal("lab_read")).toBeNull();

  await database.owner.execute(sql`truncate accounts cascade`);
  await database.owner.execute(sql`insert into used_free_weeks (email_hash) values (${emailHash("planless@example.test")})`);
  await signIn("planless", { student: true });
  const planless = await enterStudentRequest();
  expect(await planless?.uploadRefusal("analytics_read")).toBe("Pick a plan to get new weekly schedules.");
  expect(await planless?.uploadRefusal("lab_read")).toBeNull();
});

it("lets a paying Student make every upload", async () => {
  await signIn("paying", { student: true, plan: true });
  const entry = await enterStudentRequest();
  for (const purpose of ["weekly_upload", "analytics_read", "practice_test_read", "lab_read"] as const) {
    expect(await entry?.uploadRefusal(purpose)).toBeNull();
  }
});
