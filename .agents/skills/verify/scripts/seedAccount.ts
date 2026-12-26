import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { createAccount } from "../../../../src/lib/accountRepository";
import { getPostgresDatabase } from "../../../../src/lib/postgres";
import { studentProfileSchema } from "../../../../src/lib/studentProfile";
import { createStudent } from "../../../../src/lib/studentRepository";
import { payForPlan, withFakeStripe } from "./fakeStripePlan";

const BASELINE_PROFILE = {
  platform: "7Sage", currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01", preferredPracticeTestDay: "SATURDAY",
  accommodationMultiplier: 1,
  dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 90, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 150, SUNDAY: 90 },
};

/** Each tsImport loads separate modules, so a fake Stripe set in one import does not reach another. */
export function seedAccount(fakeStripeState: string, { email, role, onboarded }: { email: string; role: "student" | "admin"; onboarded: boolean }) {
  const profile = studentProfileSchema.parse(BASELINE_PROFILE);
  return withFakeStripe(fakeStripeState, async (stripe) => {
    const account = await createAccount({ name: email.split("@")[0], email, googleId: `verify-google-${randomBytes(12).toString("hex")}` });
    if (!account) throw new Error(`An Account already exists for ${email}. Choose another email.`);
    if (role === "admin") await getPostgresDatabase().execute(sql`update accounts set role = 'admin' where id = ${account.id}`);
    if (onboarded && !(await createStudent(account.id, profile))) throw new Error(`No student saved for ${email}.`);
    if (onboarded && role === "student") await payForPlan(stripe, email, new Date());
    return { email, role, accountId: account.id, onboarded };
  });
}
