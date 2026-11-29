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
