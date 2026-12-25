import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { createAccount } from "../../../../src/lib/accountRepository";
import { getPostgresDatabase } from "../../../../src/lib/postgres";
import { studentProfileSchema } from "../../../../src/lib/studentProfile";
import { createStudent } from "../../../../src/lib/studentRepository";
import { payForPlan, withFakeStripe } from "./fakeStripePlan";

// The feature map's baseline onboarding answers.
const BASELINE_PROFILE = {
  platform: "7Sage", currentScore: 150, goalScore: 165, goalTestDate: "2027-06-01", preferredPracticeTestDay: "SATURDAY",
  accommodationMultiplier: 1,
  dailyCapacityMinutes: { MONDAY: 90, TUESDAY: 90, WEDNESDAY: 90, THURSDAY: 90, FRIDAY: 90, SATURDAY: 150, SUNDAY: 90 },
};

/** Loads the app and its fake Stripe in one import. A second import gets its own Stripe module, which calls the real Stripe. */
export function seedAccount(fakeStripeState: string, { email, role, onboarded }: { email: string; role: "student" | "admin"; onboarded: boolean }) {
  return withFakeStripe(fakeStripeState, async (stripe) => {
    const account = await createAccount({ name: email.split("@")[0], email, googleId: `verify-google-${randomBytes(12).toString("hex")}` });
    if (!account) throw new Error(`An Account already exists for ${email}. Choose another email.`);
    if (role === "admin") await getPostgresDatabase().execute(sql`update accounts set role = 'admin' where id = ${account.id}`);
    if (onboarded && !(await createStudent(account.id, studentProfileSchema.parse(BASELINE_PROFILE)))) throw new Error(`No student saved for ${email}.`);
    if (onboarded && role === "student") await payForPlan(stripe, email, new Date());
    return { email, role, accountId: account.id, onboarded };
  });
}
