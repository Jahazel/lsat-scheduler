import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createPostgresConnection } from "../../src/lib/postgres";
import { migrateUpTo } from "./partialMigrations";
import { createPostgresTestDatabase } from "./testDatabase";

const TAG = "0030_student_joined_from_first_snapshot";

let database: Awaited<ReturnType<typeof createPostgresTestDatabase>>;
let connection: ReturnType<typeof createPostgresConnection>;
let migrateRest: () => Promise<void>;

beforeEach(async () => {
  database = await createPostgresTestDatabase();
  connection = createPostgresConnection({ database: database.name });
  migrateRest = await migrateUpTo(connection.db, TAG);
});

afterEach(async () => {
  await connection.close();
  await database.cleanup();
});

async function student(email: string, createdAt: string, snapshotTimes: string[]) {
  const { db } = connection;
  const [account] = (await db.execute<{ id: string }>(sql`
    insert into accounts (email, name, google_id) values (${email}, ${email}, ${`google-${email}`}) returning id
  `)).rows;
  const [row] = (await db.execute<{ id: string }>(sql`
    insert into students (
      account_id, platform, current_score, goal_score, goal_test_date, preferred_practice_test_day, accommodation,
      monday_capacity_minutes, tuesday_capacity_minutes, wednesday_capacity_minutes, thursday_capacity_minutes,
      friday_capacity_minutes, saturday_capacity_minutes, sunday_capacity_minutes, created_at
    ) values (
      ${account!.id}::uuid, '7Sage', 150, 165, '2027-06-01', 'SATURDAY', 1, 90, 90, 90, 90, 90, 90, 90, ${createdAt}::timestamptz
    )
    returning id
  `)).rows;
  for (const [index, approvedAt] of snapshotTimes.entries()) {
    await db.execute(sql`
      insert into analytics_snapshots (
        student_id, week_of, approved_at, lr_accuracy_by_type, lr_top_priority_logic_types,
        extraction_source, extracted_at, extracted_values_match, is_latest_analytics, confirmed_at
      ) values (
        ${row!.id}::uuid, ${`2026-10-${12 + index * 7}`}::date, ${approvedAt}::timestamptz, '{"Strengthen": 0.7}'::jsonb,
        '{}'::text[], '7sage_screenshot', ${approvedAt}::timestamptz, true, true,
        ${approvedAt}::timestamptz
      )
    `);
  }
  return row!.id;
}

async function joinedAt() {
  const rows = (await connection.db.execute<{ email: string; created_at: string }>(sql`
    select accounts.email, to_char(students.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') as created_at
    from students join accounts on accounts.id = students.account_id order by accounts.email
  `)).rows;
  return Object.fromEntries(rows.map((row) => [row.email, row.created_at]));
}

const BACKFILL = "2026-12-02 00:47:41.198915+00";

async function seedEveryCase() {
  await student("backfilled@example.test", BACKFILL, ["2026-12-05 10:00:00+00", "2026-11-30 04:10:00.123456+00", "2026-12-01 09:00:00+00"]);
  await student("later-snapshot@example.test", "2026-11-20 15:00:00+00", ["2026-11-25 15:00:00+00"]);
  await student("same-time@example.test", "2026-11-21 15:00:00+00", ["2026-11-21 15:00:00+00"]);
  await student("no-snapshot@example.test", BACKFILL, []);
}

const corrected = {
  "backfilled@example.test": "2026-11-30T04:10:00.123456",
  "later-snapshot@example.test": "2026-11-20T15:00:00.000000",
  "same-time@example.test": "2026-11-21T15:00:00.000000",
  "no-snapshot@example.test": "2026-12-02T00:47:41.198915",
};

it("moves a join date back to the student's earliest snapshot and leaves every other student unchanged", async () => {
  await seedEveryCase();

  await migrateRest();

  expect(await joinedAt()).toEqual(corrected);
});

it("gives the same join dates when the statement runs a second time", async () => {
  await seedEveryCase();
  await migrateRest();

  await connection.db.execute(sql.raw(readFileSync(`migrations/${TAG}.sql`, "utf8")));

  expect(await joinedAt()).toEqual(corrected);
});
