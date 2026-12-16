import { afterAll } from "vitest";
import { closePostgresDatabase } from "../../src/lib/postgres";

process.env.EMAIL_HASH_SECRET ||= "postgres-tests-email-hash-secret-0123456789";

afterAll(closePostgresDatabase);
