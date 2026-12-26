import { createPostgresTestDatabase } from "./testDatabase";

export default async function setup() {
  // Postgres refuses to copy a database that has open connections, so no test connects to the template.
  const template = await createPostgresTestDatabase();
  // Vitest passes these generated settings to its workers. No env file is read.
  process.env.POSTGRES_TEST_TEMPLATE = template.name;
  try {
    const shared = await createPostgresTestDatabase();
    process.env.DATABASE_URL = shared.setting;
    return async () => {
      await shared.cleanup();
      await template.cleanup();
    };
  } catch (error) {
    await template.cleanup();
    throw error;
  }
}
