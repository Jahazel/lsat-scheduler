import { expect, it } from "vitest";
import { hashPassword, passwordMatches } from "./passwordHash";

it("hashes with bcrypt at cost 12 and matches only the same password", async () => {
  const hash = await hashPassword("a long enough password");

  expect(hash).toMatch(/^\$2b\$12\$/);
  expect(await passwordMatches("a long enough password", hash)).toBe(true);
  expect(await passwordMatches("another password", hash)).toBe(false);
});
