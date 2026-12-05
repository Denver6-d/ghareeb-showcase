import { defineConfig } from "drizzle-kit";

// Used by `npm run db:generate` only: it compares src/db/schema.ts with the migrations in
// ./drizzle and writes a new SQL file for the difference. It needs no database connection.
// Applying migrations is done by the server's own code (src/db/migrate.ts), not by drizzle-kit.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
