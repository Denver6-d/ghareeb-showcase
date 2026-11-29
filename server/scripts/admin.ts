// Admin CLI for the ghareeb server. Reads ADMIN_TOKEN (and optionally ADMIN_URL) from the
// environment or from server/.env. The token is never printed.
//
//   npm run admin -- reports [open|dismissed|actioned|all]
//   npm run admin -- dismiss <reportId>
//   npm run admin -- suspend <reportId>
//   npm run admin -- unsuspend <accountId>
//
// Default server: http://127.0.0.1:8080 (change it with --url or ADMIN_URL).

import { parseArgs } from "node:util";

const USAGE = `Usage: npm run admin -- <command> [--url http://127.0.0.1:8080]

  reports [open|dismissed|actioned|all]   list reports (default: open)
  dismiss <reportId>                      close a report without action
  suspend <reportId>                      suspend the reported account and close the report
  unsuspend <accountId>                   lift a suspension

ADMIN_TOKEN must be set in the environment or in server/.env.`;

interface AdminReport {
  id: string;
  priority: boolean;
  hasEvidence: boolean;
  reportedAccountId: string;
  reportedAccountSuspended: boolean;
  reason: string;
  status: string;
  createdAt: string;
  messages: { from: "reported" | "reporter"; text: string }[];
  unverifiedCount: number;
  textDeletedAt: string | null;
}

function fail(message: string): never {
  console.error(`error: ${message}\n\n${USAGE}`);
  process.exit(2);
}

function loadEnv(): void {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: the environment must have the token.
  }
}

async function call(url: string, token: string, method: string, path: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${url}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error(`cannot reach ${url} (is the server running?)`);
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (response.status === 404 && data.error === "not_found") {
    throw new Error("the admin routes are off: set ADMIN_TOKEN in the server's .env and restart it");
  }
  if (response.status === 401) throw new Error("wrong ADMIN_TOKEN");
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.error ?? "unknown error"}`);
  return data;
}

function printReport(report: AdminReport): void {
  const suspended = report.reportedAccountSuspended ? "  [SUSPENDED]" : "";
  const flags = [report.priority ? "PRIORITY" : "", report.hasEvidence ? "" : "no evidence"].filter(Boolean);
  const flagText = flags.length > 0 ? `  [${flags.join(", ")}]` : "";
  console.log(`\n■ ${report.id}  ${report.status.toUpperCase()}  ${report.reason}  ${report.createdAt}${flagText}`);
  console.log(`  reported account: ${report.reportedAccountId}${suspended}`);
  if (report.textDeletedAt) {
    console.log(`  text deleted on ${report.textDeletedAt} (retention period)`);
  } else if (report.messages.length === 0) {
    console.log("  no verified messages");
  }
  for (const message of report.messages) {
    console.log(`  ${message.from === "reported" ? "REPORTED ›" : "reporter ›"} ${message.text}`);
  }
  if (report.unverifiedCount > 0) console.log(`  (${report.unverifiedCount} message(s) failed verification and were dropped)`);
}

async function main(): Promise<void> {
  loadEnv();
  const { values, positionals } = (() => {
    try {
      return parseArgs({ options: { url: { type: "string" }, help: { type: "boolean" } }, allowPositionals: true });
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    }
  })();
  if (values.help || positionals.length === 0) {
    console.log(USAGE);
    return;
  }
  const token = process.env["ADMIN_TOKEN"]?.trim();
  if (!token) fail("ADMIN_TOKEN is not set");
  const url = (values.url ?? process.env["ADMIN_URL"] ?? "http://127.0.0.1:8080").replace(/\/+$/, "");
  const [command, argument] = positionals;

  switch (command) {
    case "reports": {
      const status = argument ?? "open";
      if (!["open", "dismissed", "actioned", "all"].includes(status)) fail(`unknown status "${status}"`);
      const query = status === "all" ? "" : `?status=${status}`;
      const { reports } = (await call(url, token, "GET", `/admin/reports${query}`)) as { reports: AdminReport[] };
      console.log(`${reports.length} report(s)${status === "all" ? "" : ` with status ${status}`}`);
      for (const report of reports) printReport(report);
      return;
    }
    case "dismiss":
    case "suspend": {
      if (!argument) fail(`${command} needs a report id`);
      const { report } = (await call(url, token, "POST", `/admin/reports/${encodeURIComponent(argument)}/resolve`, {
        action: command,
      })) as { report: AdminReport };
      console.log(command === "suspend" ? "✓ account suspended, report actioned" : "✓ report dismissed");
      printReport(report);
      return;
    }
    case "unsuspend": {
      if (!argument) fail("unsuspend needs an account id");
      await call(url, token, "POST", `/admin/accounts/${encodeURIComponent(argument)}/unsuspend`);
      console.log(`✓ ${argument} is no longer suspended`);
      return;
    }
    default:
      fail(`unknown command "${command ?? ""}"`);
  }
}

main().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
