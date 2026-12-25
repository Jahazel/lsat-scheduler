import { afterAll, vi } from "vitest";
import { closePostgresDatabase } from "../../src/lib/postgres";

process.env.EMAIL_HASH_SECRET ||= "postgres-tests-email-hash-secret-0123456789";

vi.mock("bcryptjs", async (importOriginal) => {
  const { default: bcrypt } = await importOriginal<typeof import("bcryptjs")>();
  const LOWEST_COST_FOR_SPEED = 4;
  return { default: { ...bcrypt, hash: (password: string) => bcrypt.hash(password, LOWEST_COST_FOR_SPEED) } };
});

afterAll(closePostgresDatabase);
