import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { createPostgresConnection, postgresSettingForDatabase, requirePostgresTestTarget } from "../../src/lib/postgres";
import { applyPostgresMigrations } from "../../src/lib/postgresMigrations";

export const MIGRATION_COUNT = (JSON.parse(readFileSync(path.resolve("migrations/meta/_journal.json"), "utf8")) as { entries: unknown[] }).entries.length;

export async function createPostgresTestDatabase() {
  // The copy-site allowlist must never authorize destructive test setup.
  requirePostgresTestTarget();
  const migratedTemplate = process.env.POSTGRES_TEST_TEMPLATE;
  const name = `drillmap_test_${randomUUID().replaceAll("-", "")}`;
  const admin = createPostgresConnection({ database: "postgres" });
  let created = false;
  async function cleanup() {
    try {
      if (created) await admin.db.execute(sql`drop database ${sql.identifier(name)} with (force)`);
    } finally {
      await admin.close();
    }
  }
  try {
    await admin.db.execute(sql`create database ${sql.identifier(name)} template ${sql.identifier(migratedTemplate ?? "template0")}`);
    created = true;
    // A disposable database can lose its last commits in a crash, so it does not wait for the disk.
    await admin.db.execute(sql`alter database ${sql.identifier(name)} set synchronous_commit = off`);
    await admin.db.execute(sql`alter database ${sql.identifier(name)} set timezone = 'UTC'`);
    if (!migratedTemplate) {
      const connection = createPostgresConnection({ database: name });
      try {
        await applyPostgresMigrations({ db: connection.db });
      } finally {
        await connection.close();
      }
    }
    return { name, setting: postgresSettingForDatabase(name), cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
