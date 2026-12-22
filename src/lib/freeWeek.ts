import { eq } from "drizzle-orm";
import { isAccountId } from "./accountRepository";
import { loadAccountPlanState } from "./billingRepository";
import { emailHash } from "./emailHash";
import { freeWeekEnd } from "./planStatus";
import { getPostgresDatabase, type PostgresTransaction } from "./postgres";
import { accounts, freeWeeks, students, usedFreeWeeks } from "./postgresSchema";

type Database = ReturnType<typeof getPostgresDatabase> | PostgresTransaction;

async function emailUsedFreeWeek(db: Database, email: string) {
  const [used] = await db.select({ usedOn: usedFreeWeeks.usedOn }).from(usedFreeWeeks)
    .where(eq(usedFreeWeeks.emailHash, emailHash(email)));
  return Boolean(used);
}

export async function profileSaveStartsFreeWeek(accountId: string) {
  if (!isAccountId(accountId)) return false;
  const [account] = await getPostgresDatabase().select({ role: accounts.role, email: accounts.email })
    .from(accounts).where(eq(accounts.id, accountId));
  return account?.role === "student" && !(await emailUsedFreeWeek(getPostgresDatabase(), account.email));
}

export async function startFreeWeek(db: PostgresTransaction, accountId: string, realNow: Date) {
  const account = await loadAccountPlanState(accountId, realNow, db);
  if (account?.status.kind !== "no_plan") return false;
  const [student] = await db.select({ id: students.id }).from(students).where(eq(students.accountId, accountId));
  if (!student) return false;
  const used = await db.insert(usedFreeWeeks).values({ emailHash: emailHash(account.email) })
    .onConflictDoNothing().returning({ emailHash: usedFreeWeeks.emailHash });
  if (used.length === 0) return false;
  await db.insert(freeWeeks).values({ accountId, endsAt: freeWeekEnd(realNow) });
  return true;
}

export async function startMissedFreeWeek(accountId: string, realNow: Date) {
  if (!isAccountId(accountId)) return false;
  return getPostgresDatabase().transaction((tx) => startFreeWeek(tx, accountId, realNow));
}
