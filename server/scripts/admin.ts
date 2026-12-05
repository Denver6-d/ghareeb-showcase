// Admin CLI for the ghareeb server (the logic and the rules for the token: admin-cli.ts).
//
//   npm run admin -- reports [open|dismissed|actioned|all]
//   npm run admin -- dismiss <reportId>
//   npm run admin -- suspend <reportId>
//   npm run admin -- unsuspend <accountId>
//   npm run admin -- delete-account <accountId>
//
// Server: --url, else ADMIN_URL, else http://127.0.0.1:8080. Token: ADMIN_TOKEN, else (local
// server only) server/.env, else a hidden prompt. The token is never printed. docs/server.md.

import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { readHidden, runAdmin } from "./admin-cli.js";

/** ADMIN_TOKEN from .env in the current folder (server/ under npm), and nothing else from it. */
function readDotEnvToken(): string | undefined {
  try {
    return parseEnv(readFileSync(".env", "utf8"))["ADMIN_TOKEN"];
  } catch {
    return undefined;
  }
}

const code = await runAdmin({
  argv: process.argv.slice(2),
  env: { ADMIN_URL: process.env["ADMIN_URL"], ADMIN_TOKEN: process.env["ADMIN_TOKEN"] },
  fetch,
  readDotEnv: readDotEnvToken,
  prompt: () => readHidden("Admin token (typing is hidden): ", process.stdin, process.stderr),
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});
process.exitCode = code;
