// Applies the SQL migrations in server/drizzle to the database in DATABASE_URL.
//
//   npm run db:migrate
//
// It reads server/.env the same way the server does. It prints whether it worked and, on a
// failure, the database error code only: never DATABASE_URL (it holds the password) and never
// an error message.

import { loadEnvFile } from "../src/config.js";
import { connectDatabase } from "../src/db/client.js";
import { loadDatabaseConfig } from "../src/db/config.js";
import { databaseErrorCode } from "../src/db/errors.js";

loadEnvFile();

let url: string | undefined;
try {
  url = loadDatabaseConfig().url;
} catch (err) {
  // These messages are written in src/db/config.ts and never contain the value.
  console.error(err instanceof Error ? err.message : "DATABASE_URL is not valid");
  process.exit(2);
}
if (url === undefined) {
  console.error("DATABASE_URL is not set (in the environment or server/.env). Nothing to migrate.");
  process.exit(2);
}

const connection = connectDatabase(url);
try {
  await connection.migrate();
  console.log("migrations applied: the database is up to date");
} catch (err) {
  console.error(`migration failed, database error code: ${databaseErrorCode(err)}`);
  process.exitCode = 1;
} finally {
  await connection.close();
}
