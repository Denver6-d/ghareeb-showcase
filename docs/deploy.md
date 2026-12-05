# Deploying the server (Render + Neon, free)


The server runs as a free web service on [Render](https://render.com) in Frankfurt, with a
[Neon](https://neon.com) Postgres 18 database in Frankfurt. `render.yaml` in the repository root
is the Render Blueprint: it holds every setting except the three secrets.

## 1. The database (Neon)

1. Create a Neon project: Postgres 18, region **AWS Europe (Frankfurt)**.
2. Copy the **direct** connection string (the host name has no `-pooler` in it). It looks like
   `postgresql://<user>:<password>@<host>.eu-central-1.aws.neon.tech/<database>?sslmode=require&channel_binding=require`.
   Do not paste it into any file: it goes into the Render dashboard in the next step.

Nothing else is needed: the server creates the tables itself when it starts.

## 2. The web service (Render)

1. Push this repository to GitHub.
2. In Render: **New → Blueprint**, choose the repository. Render reads `render.yaml`.
3. Render asks for the three values that are not in the file:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The Neon connection string from step 1. |
   | `OPENAI_API_KEY` | The key for the OpenAI Moderation API. |
   | `ADMIN_TOKEN` | At least 24 random characters, or empty to turn the admin routes off. |

   These three live only in the Render dashboard. Never put them in `render.yaml` or commit them.
4. Deploy. In the logs of the first start, look for `storage: postgres`. If the server exits
   instead, the last log line says why, with a database error code.
5. Open `https://<service>.onrender.com/healthz`: it answers `{"ok":true}`.
6. After the first account is created from the app, the logs hold one `proxy_chain` line. It
   should say `"peer":"private"` and `"client":"public"`. If `client` is anything else, the
   per-IP limit on new accounts is not counting real client addresses: do not ignore it.

To build the app against the deployed server: a signed release APK, see
[release.md](release.md) (keystore, `key.properties`, build, install with adb). In short:
`flutter build apk --release --dart-define=SERVER_URL=https://<service>.onrender.com`. A release build
refuses to build or start without an `https://` `SERVER_URL` and without the upload key.

## What the server does differently there

- **`NODE_ENV=production`:** the server refuses to start without `DATABASE_URL` or
  `OPENAI_API_KEY`.
- **Migrations:** Render's free plan has no step that runs before a deploy, so in production
  the server applies the missing migrations itself at every start, before it listens, and then
  runs the same startup check as locally. Locally you still run `npm run db:migrate` by hand.
- **TLS:** a URL with `sslmode=require` connects with TLS and checks the server's certificate
  (it is treated as `sslmode=verify-full`).
- **`TRUST_PROXY=true`:** requests reach the server through Cloudflare and Render's load
  balancer, so the limit on new accounts (5 per hour per address) reads the client address from
  `X-Forwarded-For`. It reads the header from the right, skipping the proxies' own addresses,
  because everything left of the real client is whatever the client sent. Leave `TRUST_PROXY`
  unset anywhere the server is reached directly: the header is then ignored.
- **A sleeping database:** Neon's free compute stops after 5 minutes without a query and drops
  its connections. The server closes idle connections after 10 seconds, so there is normally
  nothing to drop; a dropped one is logged as `database_error` / `idle_connection` with a code
  and nothing else happens. The next query opens a new connection, which wakes the database
  (usually under a second). A connection that cannot be opened is tried once more.
- **Shutdown:** on every deploy Render sends SIGTERM. The server closes the WebSockets, then the
  database connections; the app reconnects by itself.

## Keeping the free service awake

Render stops a free web service after 15 minutes without a request, and the next request then
waits about a minute. To avoid that, let an uptime monitor request
`https://<service>.onrender.com/healthz` every 10 minutes. That keeps Render awake and does not
wake the database.

One thing does wake the database without any user: the hourly job that deletes reported text
older than 90 days. It runs one small query per hour.

## Trying the built server locally

```
npm run build
npm start
```

This is the same `node dist/index.js` that Render runs, with your local `server/.env`. Local
setup is in [server.md](server.md).
