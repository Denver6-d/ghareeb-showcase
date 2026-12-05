# Ghareeb (غريب) — anonymous one-to-one chat

**[Download the Android app (APK)](https://github.com/Denver6-d/ghareeb-showcase/releases/latest)**

> This is a public showcase. The production safety word lists are private and replaced with samples.

**Ghareeb** ("stranger" in Arabic) is an Android app that pairs exactly two anonymous adults for a
text conversation. You pick a conversation type — venting, opinion, advice or boredom — and a
role, and the server matches you with someone in the complementary role: a person who needs to
vent meets a listener, a person who needs advice meets someone who gives it. There are no names,
profiles or friend lists. The app is Arabic-first (right-to-left) with English as a second
language. I built both halves: the Flutter client and the Node.js relay server, deployed on free
tiers.

<p align="center">
  <img src="docs/screenshots/home.png" width="180" alt="Home screen: the four conversation types">
  <img src="docs/screenshots/chat.png" width="180" alt="A chat in progress">
  <img src="docs/screenshots/history.png" width="180" alt="History: chats saved on the device">
  <img src="docs/screenshots/account.png" width="180" alt="Account: the account id and the delete button">
</p>

## Key features

- **Four conversation types with roles:** venting (venter ↔ listener), opinion and advice
  (seeker ↔ giver), boredom (no roles). Two people with the same role are never matched.
- **Anonymous by design:** no sign-in screen. The only identity is an optional gender badge, with
  optional same-gender matching. 18+ confirmation on first launch.
- **Text only:** links, phone numbers, e-mail addresses and social handles are rejected.
- **Safety:** a layered message filter, help resources when a message shows self-harm signals,
  and report and block in every chat. Repeated verified reports suspend the account.
- **Live chat details:** typing indicator, delivery acknowledgements, a "thank you" for the
  helper, and a 30-second grace period that resumes the chat after a dropped connection.
- **Private history:** past chats are kept only on the phone, in an encrypted database.
- **Account deletion in the app:** one button deletes the account on the server and wipes the
  phone. Reports are kept without the account id, so deleting an account never erases the
  evidence against it.
- **Arabic and English:** full right-to-left layout, switchable in the app.

## Architecture

```mermaid
flowchart LR
    subgraph phone["Android phone"]
        app["Flutter app<br/>Riverpod · Arabic RTL + English"]
        history[("Chat history<br/>encrypted SQLite")]
        keystore["Android Keystore<br/>account token · history key"]
        app --- history
        app --- keystore
    end

    proxy["Cloudflare and<br/>Render load balancer"]

    subgraph render["Render web service"]
        server["Fastify + WebSocket server<br/>matching · relay · safety filter"]
    end

    db[("Neon PostgreSQL<br/>accounts · blocks · reports")]
    openai["OpenAI<br/>Moderation API"]

    app <-->|"HTTPS + WSS"| proxy
    proxy <--> server
    server -->|"TLS, certificate verified"| db
    server -->|"message text only,<br/>no account id"| openai
```

- The app creates an anonymous account over HTTPS once, then keeps one WebSocket open. The token
  travels in the first WebSocket message, never in a URL.
- The server holds the queue and the active chats **in memory** and only relays messages. It
  writes to PostgreSQL only for accounts, blocks, suspensions and reports.
- Every message passes the safety filter before it is relayed: local checks first, then the
  OpenAI Moderation API with a 3-second budget.
- Chat history never leaves the phone. The only chat text the server ever stores is the messages
  of a chat that a user reported, and that text is deleted after 90 days.
- Each client–server message is specified in [docs/protocol.md](docs/protocol.md).

## Engineering highlights

- **Anonymous token auth:** the token is 32 random bytes and the database stores only its
  SHA-256 hash, so a database leak cannot be used to sign in as anyone.
- **The server never stores chat text:** messages are relayed from memory and logs carry event
  names and error codes only, so there is no conversation data to leak or subpoena.
- **Moderation that understands reported speech:** a local Arabic (Iraqi dialect) layer runs
  before OpenAI and tells "my boss called me …" from a direct insult, because the API scores a
  quoted insult like a real one and would block exactly what people come here to vent.
- **HMAC-sealed report evidence:** the server keeps an HMAC-SHA256 seal per relayed message, not
  the text, so a reporter's transcript can be verified and a forged one cannot suspend anyone.
- **Encrypted on-device history:** SQLite3MultipleCiphers through Drift, with a random 256-bit
  key held in the Android Keystore, so a copied database file is unreadable.
- **Least-privilege database role:** the server's role is not a superuser and is confined to one
  database, and a startup check verifies the exact per-table privileges the code uses.
- **Contract tests, in memory vs PostgreSQL:** every store runs one shared test contract against
  its in-memory and its PostgreSQL implementation (PGlite with the real migrations), so the two
  cannot drift apart.
- **Proxy-aware rate limiting:** the per-IP limit on new accounts reads `X-Forwarded-For` from the
  right and skips only known proxy hops, because the leftmost entry is whatever the client sent.
- **Graceful shutdown:** on SIGTERM the server closes every WebSocket, then the database pool, so
  a deploy ends no query halfway; the app reconnects with backoff.
- **Free-tier deployment:** migrations run at startup (no pre-deploy hook), the health check
  never touches the database (keep-alive pings don't wake it), and a dropped idle connection or a
  sleeping database costs one retry, not a crash.

## Testing

| Part | Command | Result |
|---|---|---|
| Server | `npm test` in `server/` | **1119 tests** in 27 files, all passing |
| App | `flutter test` in `app/` | **299 tests** in 15 files, all passing |

`npm run typecheck` (TypeScript strict) and `flutter analyze` report no issues.

The server tests use real WebSocket connections against an in-process server, an in-memory
PostgreSQL (PGlite) with the real migrations, and a small fake PostgreSQL TCP server for
connection failures. The moderation API is always mocked: no test makes a network call.

## Tech stack

| | |
|---|---|
| App | Flutter 3.50 (Dart), Riverpod, Drift + SQLite3MultipleCiphers, flutter_secure_storage, web_socket_channel |
| Server | Node.js 26, TypeScript 7 (strict, ESM), Fastify 5, `@fastify/websocket`, Zod |
| Data | PostgreSQL 18, Drizzle ORM and migrations, `pg` |
| Tests | Vitest, PGlite, flutter_test |
| Hosting | Render (web service, Blueprint in `render.yaml`), Neon (PostgreSQL), Cloudflare in front |
| Moderation | OpenAI Moderation API behind a local word-list and rules layer |

## Run it locally

You need Node.js 26 and Flutter 3.50 with an Android emulator. No database and no API key are
needed for a first run: without them the server keeps data in memory and uses only the local
safety layer.

```
cd server
npm install
npm run dev          # the server, on http://localhost:8080

cd app
flutter run          # the app, on the emulator (it reaches the PC at 10.0.2.2:8080)

cd server
npm run partner      # a second chat user in the terminal, to talk to the app
```

PostgreSQL setup, the database role and its privileges, and the developer tools are in
[docs/server.md](docs/server.md).

## Deploying

The server runs on Render's free plan with a Neon PostgreSQL database; `render.yaml` holds every
setting except the three secrets, which live only in the hosting dashboard. Step by step:
[docs/deploy.md](docs/deploy.md). A signed release APK: [docs/release.md](docs/release.md).

## Documentation

| Document | What is in it |
|---|---|
| [docs/protocol.md](docs/protocol.md) | Every HTTP and WebSocket message with examples, the reconnect rules, the safety filter, reports and suspension |
| [docs/server.md](docs/server.md) | Local PostgreSQL setup, the database role and the privileges it needs, npm commands, the terminal test partner |
| [docs/deploy.md](docs/deploy.md) | Render + Neon deployment and what the server does differently in production |
| [docs/release.md](docs/release.md) | Building, signing and installing the release APK |
| [docs/db-plan.md](docs/db-plan.md) | The design notes behind the move from in-memory stores to PostgreSQL |
| [docs/design/](docs/design) | HTML mock-ups of the nine screens |

## Repository layout

```
app/       Flutter Android client (lib/, test/, android/)
server/    Node.js + TypeScript relay server (src/, scripts/, drizzle/ migrations)
docs/      Protocol, setup, deployment, release and design documents
```
