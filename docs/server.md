# Server: setup and tools

How to run the relay server (`server/`) on your own machine: the PostgreSQL database, the npm
commands, the terminal test partner and the moderation check. Deploying is in
[deploy.md](deploy.md); every client–server message is in [protocol.md](protocol.md).

## Database (PostgreSQL)

The server keeps accounts, blocks, suspensions and reports in PostgreSQL. It never stores chat
messages: the only chat text in the database is reported messages, deleted after 90 days.

Without `DATABASE_URL` the server keeps everything in memory, loses it on every restart and logs
a `storage_in_memory` warning. That is only allowed in development: with `NODE_ENV=production` it
refuses to start.

### Local setup

1. Install PostgreSQL (16 or newer) with the official installer from postgresql.org.
2. As the `postgres` superuser (`psql -U postgres`), create a role for the server and a database.
   The role is not a superuser and can only reach this database:

   ```sql
   CREATE ROLE ghareeb_app LOGIN PASSWORD 'choose-a-password';
   CREATE DATABASE ghareeb;
   REVOKE ALL ON DATABASE ghareeb FROM PUBLIC;
   GRANT CONNECT, CREATE ON DATABASE ghareeb TO ghareeb_app;  -- CREATE: the "drizzle" schema that records migrations
   \c ghareeb
   GRANT USAGE, CREATE ON SCHEMA public TO ghareeb_app;       -- the tables themselves
   ```

3. In `server/.env` (git-ignored; copy `server/.env.example`), set:

   ```
   DATABASE_URL=postgres://ghareeb_app:<password>@localhost:5432/ghareeb
   ```

   Replace `<password>` with the role's password. Characters such as `@`, `:`, `/` or `#` in the
   password must be percent-encoded (`@` is `%40`). Never commit this value.
4. Create the tables, in `server/`:

   ```
   npm run db:migrate
   ```

   It prints `migrations applied: the database is up to date`. Run it again after pulling a change
   that adds a file to `server/drizzle/`; it only applies what is missing.

At startup the server checks that the database is reachable, that every migration is applied and
that the role may use the tables. If not, it logs the error code and exits with a message that
says to run `npm run db:migrate`. When the check passes it logs `storage: postgres`. Logs never
contain `DATABASE_URL`, the host or a database error message: only codes.

If another role runs the migrations (so it owns the tables), `ghareeb_app` needs exactly these
privileges, which the startup check verifies:

```sql
GRANT USAGE ON SCHEMA drizzle TO ghareeb_app;
GRANT SELECT ON drizzle.__drizzle_migrations TO ghareeb_app;
GRANT SELECT, INSERT, UPDATE ON accounts TO ghareeb_app;
GRANT SELECT, INSERT ON blocks TO ghareeb_app;
GRANT SELECT, INSERT, UPDATE ON reports TO ghareeb_app;
GRANT SELECT, INSERT, DELETE ON report_messages TO ghareeb_app;
```

To stop the server, press Ctrl+C (or send SIGTERM): it closes every WebSocket, then the
database connections.

## Running the server

In `server/`:

| Command | What it does |
|---|---|
| `npm run dev` | Runs the TypeScript directly and restarts on every change. For development. |
| `npm run build` | Compiles `src/` to JavaScript in `dist/` (tests are left out). |
| `npm start` | Runs the compiled server with plain Node: `node dist/index.js`. Needs `npm run build` first. |

The server listens on `PORT` (default 8080) on every interface (`0.0.0.0`). `GET /healthz`
answers `{"ok":true}` from memory: it never touches the database.

Node.js is pinned to **26.13.1** (`server/.node-version`, `engines` in `server/package.json`,
`NODE_VERSION` in `render.yaml`; a test keeps the three in step). Node 26 is the Active LTS line
and is the version the tests run on.

## The hourly cleanup

Once an hour the server does two things, in this order, and logs only counts:

1. **Inactive accounts.** Accounts whose last sign-in was more than `INACTIVE_ACCOUNT_MONTHS`
   months ago (default 12; an account that never signed in counts from the day it was created)
   are deleted, at most 200 per run, by the same code as "Delete my account": the account row and
   its blocks go, and reports stay without the account's id. An account that is connected is
   never deleted. Log line: `inactive_accounts_deleted` with the number.
2. **Reported text.** The text of reports older than `REPORT_RETENTION_DAYS` (default 90) is
   deleted, and reports about deleted accounts whose text is gone are removed entirely. Log
   line: `report_text_deleted` with the number.

If the database cannot be reached, the step logs `database_error` with a code and tries again an
hour later. The privacy policy states both periods: if you change either variable on Render,
change the four policy pages too (`server/src/policy-pages.test.ts` only checks the defaults).

## Chatting with the terminal test partner

`npm run partner` (in `server/`) is a second chat user in the terminal, to test the phone app
against. It creates its own anonymous account, joins the queue and prints what the server sends.
Type a line to send it; `/help` lists the commands, `npm run partner -- --help` the options.

It connects to, in this order:

1. the `--url` flag;
2. the `PARTNER_URL` environment variable;
3. otherwise the local server, `http://127.0.0.1:8080`.

To chat with the phone over the internet, through the deployed server:

```
npm run partner -- --url https://ghareeb.example.com
```

or, in PowerShell, once per terminal: `$env:PARTNER_URL = "https://ghareeb.example.com"`,
then `npm run partner`. Give only the address: an `https://` address uses TLS for the WebSocket
too (`wss://…/v1/ws`), `http://` uses `ws://`, and any path is ignored. On the free plan a server
that was asleep can take about a minute to answer the first request. Each run creates a new
account, and the server allows 5 per hour from one address.

## Admin: reports and suspensions

The admin routes exist only when the server has `ADMIN_TOKEN` (at least 24 characters, or the
server refuses to start). Without it they answer 404 like any unknown path. Every request needs
`Authorization: Bearer <token>`; the server compares it in constant time (both sides are hashed
with SHA-256 first) and logs only `admin_unauthorized` for a wrong one, never the token. The
token must still be long and random: a 32-byte random token cannot be guessed.

Wrong tokens are limited per IP address: after 10 requests with a wrong or missing token within
15 minutes, every admin request from that address is answered 429 for the rest of the window,
even with the right token (the token is no longer compared, so guessing cannot continue).
Requests with the right token are never counted. If you lock yourself out by mistyping, wait 15
minutes, or use another network. The address is kept in memory only and is never logged; the log
gets `admin_unauthorized` and `admin_rate_limited` lines without it.

`npm run admin` (in `server/`) is the tool for them:

| Command | What it does |
|---|---|
| `reports [open\|dismissed\|actioned\|all]` | Lists reports (default: open). Priority reports (a "minor" report without evidence) come first. Each shows its reason, whether it has evidence, the reported account and whether it is suspended, and the verified messages, unless the 90-day retention already deleted the text. The reporter's account is never shown. A report about an account that its owner has deleted says so in place of the account id: it can be dismissed, not suspended. |
| `dismiss <reportId>` | Closes an open report without action. |
| `suspend <reportId>` | Suspends the reported account (its current chat ends, it cannot queue again) and closes the report as actioned. |
| `unsuspend <accountId>` | Lifts a suspension. |
| `delete-account <accountId>` | Deletes an account for good, for an owner who asks by email and quotes their account id (the app shows it in the Account tab and on the suspension screen). It does what "Delete my account" in the app does: the account's record and its blocks are deleted; reports stay without its id, and reports about it are deleted when they are 90 days old. A phone still signed in is told and wipes itself. It cannot be undone. |

**Server:** the `--url` flag, else the `ADMIN_URL` environment variable, else the local server,
`http://127.0.0.1:8080`. Any server not on this computer needs `https://`: the tool refuses to
send the token over plain `http://` and never follows a redirect.

**Token:** the `ADMIN_TOKEN` environment variable; for the local server only, else `ADMIN_TOKEN`
in `server/.env`; otherwise the tool asks for it, and nothing you type or paste is shown. There is
no token option: a token on the command line would stay in your PowerShell history. The tool
never prints the token, also not in its errors. It prints which server it calls and where the
token came from, before calling.

### Making a token for production

In PowerShell (32 random bytes from the system's secure generator, as base64url: 43 characters):

```powershell
$b = [byte[]]::new(32); [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_'); Remove-Variable b
```

It prints the token once. Paste it into Render (the web service → **Environment** →
`ADMIN_TOKEN`) and into your password manager, then clear the screen (`cls`). The history keeps
only the command, not the token. Saving the variable restarts the service. To change the token
later, make a new one the same way and replace the old value. Never put the production token in a
file, `server/.env` included.

### Running the tool against production

In `server/`:

```powershell
npm run admin -- reports --url https://ghareeb.example.com
```

It asks `Admin token (typing is hidden):`. Paste the token and press Enter. To run several
commands in one terminal without pasting it each time:

```powershell
$env:ADMIN_URL = "https://ghareeb.example.com"
$env:ADMIN_TOKEN = [Net.NetworkCredential]::new('', (Read-Host 'Admin token' -AsSecureString)).Password
npm run admin -- reports
npm run admin -- suspend <reportId>
Remove-Item Env:ADMIN_TOKEN, Env:ADMIN_URL
```

`Read-Host -AsSecureString` hides the input and keeps the token out of the history. Never type
`$env:ADMIN_TOKEN = "<the token>"`: that line, token included, is saved in the history. The
variable lasts until the terminal is closed or `Remove-Item` removes it. A server that was asleep
can take about a minute to answer the first request; the tool waits up to 90 seconds.

## Checking the moderation service

To see how fast the OpenAI Moderation API answers the server, run this in `server/`:

```
npm run modcheck -- <text>
```

It reads `server/.env` like the server does and calls the API three times with the server's own
client and a 15 second timeout. For each call it prints the HTTP status, the time in milliseconds,
whether the text was flagged, and the five highest category scores. It never prints the API key,
the text, or a response body. The server itself waits `MODERATION_TIMEOUT_MS` (default 3000) and
delivers the message if the API has not answered by then.
