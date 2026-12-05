# Plan: PostgreSQL for the server

Status: **approved, steps 1 to 9 done.** The config, the schema and first migration, and the
PostgreSQL account, block and report stores, each passing the same contract tests as its
in-memory version, with a failure path at every call site. The daily report limit is counted from
the `reports` table. With `DATABASE_URL`, `index.ts` uses the three stores, checks the database at
startup (`src/db/check.ts`) and closes the pool on shutdown after the sockets. End-to-end tests run
the whole server on PGlite through the three stores, across a restart.

Step 10 in part: the server started against a local PostgreSQL 18.7, passed the startup check and
logged `storage: postgres`. Still to do by hand: create an account from the app, restart the
server, and check that the app still signs in.

Notes from the implementation:

- `drizzle-kit` loads `.env` from the folder it runs in, by itself. `npm run db:generate` does
  not need it (it only compares `schema.ts` with the migration files).
- PGlite takes several seconds to start empty, so the test helper (`src/db/testing.ts`) saves a
  migrated database under `node_modules/.cache` and later runs load it in about a second. With
  six PGlite test files starting at once, the full suite takes about 21 seconds (it was about 8).
- Blocks: `BlockStore.load(accountId)` reads an account's blocks at sign-in into an in-memory
  copy, so matching stays synchronous. A block that cannot be saved still holds in that copy
  until the server restarts.
- `npm run db:migrate` has run on a local PostgreSQL 18.7, and the server's startup check passes
  there through the real `pg` pool. The stores' queries themselves have only run on PGlite.
- The startup check asks `has_table_privilege` once per table AND privilege: given a list such
  as `'SELECT, INSERT'`, PostgreSQL answers true when any one of them is held.

Today everything the server knows lives in memory, so a restart forgets every account, block,
report and suspension. This plan moves the durable data to PostgreSQL and leaves the live state
in memory.

Three stores already sit behind interfaces (`AccountStore`, `ReportStore`, `BlockStore`), and
`buildApp` already accepts them as options. So the work is mostly: write a PostgreSQL class for
each interface and choose it in `index.ts`. `send_message`, the hot path, touches no store today
and will touch no database after.

## 1. The in-memory stores today

### Must persist

| Store | Where | Why |
|---|---|---|
| Accounts: id, token hash, created at | `InMemoryAccountStore` (`accounts.ts`) | The account is the device's identity. After a restart every phone's token is unknown today. |
| Thanks count | `Account.thanksCount` | The "helped N people" badge is earned and must not reset. |
| Suspension | `Account.suspended` | A restart lifts every suspension today. |
| Blocks | `InMemoryBlockStore` (`blocks.ts`) | "You won't be matched again" is a promise to the user. |
| Reports and reported messages | `InMemoryReportStore` (`reports.ts`) | Admin review, the 3-reporters rule, and the 90-day retention all need them to survive. |

### Should stay in memory (live state)

| Store | Where | Why |
|---|---|---|
| Connections, online count | `Hub.all`, `Hub.byAccount` (`ws.ts`) | They are open sockets. A restart closes them all. |
| Match queue | `MatchQueue` (`matching.ts`) | Waiting only means something while the socket is open. |
| Active chats, help level, "thanked" flag | `ChatRegistry` (`chat.ts`) | A chat cannot outlive its two sockets. Not storing them also means the database never records who talked to whom. |
| Grace timers, missed chat endings | `Hub.away`, `Hub.missedEnds` | 30-second timers tied to a socket. |
| Message and typing rate limits | `SlidingWindow` per connection | Windows of 2 to 3 seconds. |
| Moderation failure counter | `SafetyFilter.failures` | A counter for logs only. |

### Could go either way

| Store | Where | Recommendation |
|---|---|---|
| Ended-chat log (10 minutes: thank, report, block after a chat) | `EndedChatLog` (`chat.ts`) | **Memory.** Losing it only matters for chats that ended in the 10 minutes before a restart. |
| Message seals and their secret | `MessageSeals` (`seals.ts`) | **Memory.** A seal is derived from message text. Keeping it out of the database keeps the rule "no chat content is stored" simple and true. Cost: a report filed just after a restart has no verifiable evidence. |
| Report rate limit (10 per account per day) | `Hub.reportLimiter` | **Persist, for free:** count the account's rows in `reports` for the last 24 hours instead of keeping a second counter. Step 8, optional. |
| Account-creation rate limit (5 per IP per hour) | `creationLimiter` (`app.ts`) | **Memory.** Persisting it would put IP addresses in the database, which nothing else does. |

## 2. Schema

Four tables. There is deliberately **no chats table and no messages table**: `chat_id` and
`message_id` are opaque ids with no foreign key.

```sql
CREATE TABLE accounts (
  id            uuid        PRIMARY KEY,               -- generated by the server, as today
  token_hash    char(64)    NOT NULL UNIQUE,           -- SHA-256 hex. The token is never stored.
  created_at    timestamptz NOT NULL,
  thanks_count  integer     NOT NULL DEFAULT 0 CHECK (thanks_count >= 0),
  suspended     boolean     NOT NULL DEFAULT false,
  suspended_at  timestamptz,                           -- when; null if not suspended
  last_seen_at  date                                   -- the day of the last sign-in, no time
);
-- The UNIQUE index on token_hash serves the lookup at every auth.

CREATE TABLE blocks (
  blocker_id  uuid        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_id  uuid        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked_idx ON blocks (blocked_id);  -- "who blocked me", for the other direction

CREATE TABLE reports (
  id                   uuid        PRIMARY KEY,
  reported_account_id  uuid        NOT NULL REFERENCES accounts(id),
  reporter_account_id  uuid        NOT NULL REFERENCES accounts(id),  -- never shown to the admin
  chat_id              uuid        NOT NULL,           -- opaque: there is no chats table
  reason               text        NOT NULL CHECK (reason IN
                         ('harassment','sexual','hate','spam','personal_info','minor','other')),
  status               text        NOT NULL DEFAULT 'open'
                                   CHECK (status IN ('open','dismissed','actioned')),
  unverified_count     integer     NOT NULL DEFAULT 0 CHECK (unverified_count >= 0),
  has_evidence         boolean     NOT NULL,
  priority             boolean     NOT NULL,
  created_at           timestamptz NOT NULL,
  text_deleted_at      timestamptz,                    -- set when the retention job removed the text
  UNIQUE (reporter_account_id, chat_id)                -- one report per person per chat (hasReport)
);
CREATE INDEX reports_list_idx       ON reports (status, priority DESC, created_at DESC);
CREATE INDEX reports_suspension_idx ON reports (reported_account_id, created_at) WHERE has_evidence;
CREATE INDEX reports_purge_idx      ON reports (created_at) WHERE text_deleted_at IS NULL;

-- The ONLY chat text the server stores, and only after a report.
CREATE TABLE report_messages (
  report_id   uuid     NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  position    smallint NOT NULL CHECK (position BETWEEN 0 AND 49),  -- order in the transcript
  message_id  uuid     NOT NULL,
  from_side   text     NOT NULL CHECK (from_side IN ('reported','reporter')),
  text        text     NOT NULL CHECK (char_length(text) <= 1000),
  PRIMARY KEY (report_id, position)
);
```

Notes:

- **Text columns with CHECK, not enums.** Adding a report reason later is then a one-line
  migration.
- **Retention (90 days, `REPORT_RETENTION_DAYS`).** The existing hourly job keeps its interface
  (`deleteTextBefore(cutoff, now)`). In PostgreSQL it runs one transaction: delete the
  `report_messages` rows of every report older than the cutoff, and set `text_deleted_at`. The
  report row itself stays (reason, status, `has_evidence`), as today.
- **Times are passed in by the server** (`created_at`, the cutoff), not taken from `now()` in
  SQL. The tests control the clock, and this keeps them working.
- **Thanks** is one statement: `UPDATE accounts SET thanks_count = thanks_count + 1 WHERE id = $1
  RETURNING thanks_count`.
- **Not stored anywhere:** IP addresses, gender, chat kinds, who chatted with whom, message text
  outside reports, message seals.

## 3. Library and migrations

**Recommendation: Drizzle ORM with the `pg` driver, and `drizzle-kit` for migrations.**

- **Type-safe from one source.** The schema is written once in TypeScript
  (`src/db/schema.ts`); query results are typed from it. No hand-written row types to keep in
  sync.
- **Simple.** The server needs about a dozen queries. Drizzle's query builder reads like SQL and
  lets us drop to raw SQL where that is clearer (the retention job).
- **Migrations are plain SQL files** generated by `drizzle-kit generate` and committed in
  `server/drizzle/`. They can be read and reviewed. They are applied by `npm run db:migrate`,
  and at server start before it listens.
- **Tests without a server.** Drizzle has a driver for PGlite (PostgreSQL compiled to
  WebAssembly, in-process). The same store classes run on it unchanged. See section 4.
- **CV value.** Drizzle and PostgreSQL are a widely recognized modern TypeScript pairing.

Runner-up: **Kysely + `pg`**. Equally type-safe and closer to raw SQL, but the table types are
written by hand (or generated by a second tool), and migrations are TypeScript files instead of
SQL. A fine choice if you prefer to see every query as SQL.

Not recommended here: `postgres.js` alone (results are not typed without extra work), Prisma
(a code generator and a query engine for a dozen queries).

Versions are to be checked at install time. Nothing was installed for this plan.

New packages: `drizzle-orm`, `pg` (runtime); `drizzle-kit`, `@types/pg`,
`@electric-sql/pglite` (development only).

New setting: `DATABASE_URL` in `server/.env` (a secret: `.env` only, with a placeholder in
`.env.example`).

## 4. Testing

The 625 existing tests do not change and need no database.

- **They keep using the in-memory stores.** `buildApp()` defaults to them today and will keep
  doing so. The in-memory classes stay in the codebase as the test fakes and as the fallback.
- **One contract suite per interface, run against both implementations.** For example
  `accountStoreContract(makeStore)` holds the tests of `AccountStore` behaviour. It runs once
  with `InMemoryAccountStore` and once with `PgAccountStore`. This is what proves the fake and
  the real store behave the same, so the 625 tests remain meaningful.
- **The PostgreSQL run uses PGlite**: in-process, no install, no Docker, no network. One
  instance per test file with the migrations applied once, and `TRUNCATE` between tests.
  Expected cost: about a second per file.
- **Optional run against a real server.** If `TEST_DATABASE_URL` is set, the same contract
  suites also run against it; otherwise that run is skipped. Use it before a deploy.
- **One restart test.** Build the app on a PGlite database, create an account, block, report and
  suspend; close the app; build it again on the same database; check that everything is still
  there.

## 5. Running PostgreSQL

### Locally on Windows 11, without Docker

Two ways. Both are for you to run; I will not install anything.

- **A. The official installer (simplest).** `winget install PostgreSQL.PostgreSQL.17` (or a
  newer major), or the EDB installer from postgresql.org. It needs administrator rights and
  installs a Windows service that starts with the PC. It asks you for the `postgres` password.
- **B. The zip binaries (no admin, no service).** Download the Windows zip from the EDB
  "binaries" page, unzip to `%USERPROFILE%\dev\pgsql`, then:
  ```
  bin\initdb -D data -U postgres -A scram-sha-256 -W -E UTF8
  bin\pg_ctl -D data -l pg.log start      (and "stop" when done)
  ```
  It listens on 127.0.0.1 only. This matches how Flutter was set up on this machine.

Then, once:

```
createdb -U postgres ghareeb
psql -U postgres -c "CREATE ROLE ghareeb LOGIN PASSWORD '<your password>'"
psql -U postgres -c "ALTER DATABASE ghareeb OWNER TO ghareeb"
```

and you add `DATABASE_URL=postgres://ghareeb:<your password>@127.0.0.1:5432/ghareeb` to
`server/.env` yourself.

### Later, in deployment

- Only `DATABASE_URL` changes: it points to a managed PostgreSQL, with TLS
  (`sslmode=require`).
- A small pool (5 to 10 connections) is enough: there is no query per message.
- Migrations run as a deploy step before the new server starts.
- **Backups keep reported text too.** Their retention must be short enough to honour the 90-day
  promise, and the privacy policy should say what it is.
- The server stays a **single instance**: the queue and the active chats are in memory. This
  milestone does not change that.

## 6. Implementation order

Each step ends with typecheck and all tests passing, and can be committed alone.

| # | Step | How it is tested |
|---|---|---|
| 1 | `DATABASE_URL` in `loadConfig` and `.env.example`. No behaviour change. | Config tests. |
| 2 | Add the packages. `src/db/schema.ts`, the first generated migration, `src/db/client.ts` (pool, migrate), `npm run db:migrate`. | The migration applies on PGlite; the tables and indexes exist. |
| 3 | Contract suite for `AccountStore`, taken from today's behaviour, running on the in-memory store only. | It passes without any new production code. |
| 4 | `PgAccountStore`. | The same contract suite, on PGlite. |
| 5 | Contract suite and `PgReportStore`, with `report_messages` and the retention job. A duplicate report maps to `already_reported`. | Contract suite on both. |
| 6 | `BlockStore`: add `load(accountId)` so an account's blocks are read at auth and matching stays synchronous. Contract suite and `PgBlockStore`. | Contract suite on both; existing matching tests unchanged. |
| 7 | `index.ts`: with `DATABASE_URL`, use the PostgreSQL stores; close the pool on shutdown. Database errors are caught at each call site and never logged with their message. | The restart test from section 4. |
| 8 | Optional: the daily report limit counts rows in `reports`. | Existing limit tests, plus one across a restart. |
| 9 | Docs: README (setup), `docs/protocol.md` if any error code is added, and the project's internal privacy notes. | Read-through. |
| 10 | Manual check on your local PostgreSQL: migrate, start, create an account from the app, restart the server, the app still signs in. | By hand. |

## 7. Risks and side effects

- **Store calls can now fail.** Today no store ever throws. With a database, auth, thanks,
  report, block and the admin routes can. Every call site needs a clear failure path, or an
  unhandled rejection could take the server down. This is the largest part of step 7.
- **Database errors can contain data.** A PostgreSQL error message can quote a row ("Key
  (token_hash)=(…) already exists") or a query parameter (reported text). Logs must carry the
  error code only, never the message or detail. Query logging stays off.
- **The database holds sensitive links**: who reported whom, who blocked whom, and reported
  text. It needs a strong password, a role limited to this database, and no public access.
- **Accounts become permanent.** Today a restart wipes them and each phone silently makes a new
  one. After this, the table only grows. Cleaning up accounts that never return would need a
  `last_seen_at` column; see the open decisions.
- **Blocks are cached in memory** for matching. With one server instance the cache is always
  right. With several it would not be.
- **PGlite is not a full server.** It has one connection and no pool. The optional run against
  real PostgreSQL covers the difference.
- **Still lost on restart, by design:** active chats, the queue, and the 10-minute window to
  thank, report or block a chat that just ended (including its seals).
- **Latency.** Auth, thanks, report and block gain a database round trip (a few milliseconds
  locally). Sending a message gains nothing.
- **Install scripts.** `drizzle-kit` brings `esbuild`, which has an install script (`tsx`
  already depends on it). If npm asks to approve scripts, that is your decision as before.

## Decisions

1. **Library:** Drizzle ORM + `pg`, with `drizzle-kit` for migrations.
2. **No `DATABASE_URL`:** in development, fall back to memory with one loud startup warning.
   When `NODE_ENV=production`, refuse to start. The same production rule applies to a missing
   `OPENAI_API_KEY`.
3. **Database down while running:** close the socket; the app retries with its existing backoff.
   No protocol change. Logs carry the database error code only.
4. **`last_seen_at`** on accounts: a date with no time, updated at most once per day per account.
5. **Daily report limit:** counted from the `reports` table (step 8).
6. **Local install:** the official Windows installer, later.
