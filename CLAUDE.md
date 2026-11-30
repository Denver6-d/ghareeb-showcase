# CLAUDE.md — Ghareeb project rules

Ghareeb (غريب) is an anonymous chat app. These rules are product requirements, not suggestions.
Do not violate them without the project owner's explicit approval.

## Repository layout

- `app/` — Flutter Android client (applicationId `io.github.denver6d.ghareeb`).
- `server/` — Node.js + TypeScript relay server (ESM, `npm run dev`, `npm run typecheck`).
- `docs/protocol.md` — every client–server message (HTTP + WebSocket) with examples; keep it in sync with `server/src/protocol.ts`.
- `docs/index.md`, `docs/privacy.md`, `docs/terms.md`, `docs/ar/` — the website (GitHub Pages, Jekyll): landing page, privacy policy and terms of use in English and Arabic. Every statement there must be true of the code; `server/src/policy-pages.test.ts` checks the numbers. When stored data or a limit changes, update all four policy pages and their effective date.
- `docs/delete-account.md`, `docs/child-safety.md` (and `docs/ar/`) — two more public pages that Google Play needs: how to delete an account, and the standards against child sexual abuse and exploitation. The same rule: every statement true of the code, checked by the same test.
- `docs/play-store.md` — the checklist for publishing on Google Play, with the answer to every form. `store/` holds the store icon and feature graphic.

## Language and UI

- UI languages: Arabic (default, right-to-left) and English (left-to-right). All user-facing text lives in app/lib/l10n/app_ar.arb and app_en.arb; never hard-code UI text. First launch follows the phone's language; a small switch on Welcome and Home changes it.

## Conversation types

Every chat has **exactly two** randomly matched people. There are four conversation types:

| Type | Roles |
|---|---|
| Venting (فضفضة) | listener ↔ person venting |
| Opinion (رأي) | gives an opinion ↔ needs an opinion |
| Boredom (ملل) | random, **no roles** |
| Advice (نصيحة) | gives advice ↔ needs advice |

For role-based types, match one person from each role. Never match two people with the same role.

## Identity and anonymity

- No names, no usernames, no friends or contacts, and no profiles.
- The only identity shown is an **optional gender badge**: `male`, `female`, or `not specified`.
- Matching can optionally be **same gender only**. Respect this only when the user turns it on.
- **18+ only.** The app must require age confirmation.

## Accounts (v1)

- There is **no sign-in screen** in v1.
- On first launch, the app silently creates an anonymous account: a random ID plus a secret token.
  The token is kept in **secure device storage** (e.g. Android Keystore via flutter_secure_storage).
- The account is linked to the device. It is used for bans, the gender badge and reports.
- **The user can delete the account in the app** (Account tab, and the suspension screen): `delete_account`
  in `docs/protocol.md`. The server deletes the account's record and its blocks; the app then wipes the token,
  the history and every setting, and returns to Welcome. Reports are kept without the account's id: deleting an
  account must never erase the evidence against it. A report about a deleted account is deleted when its text
  expires. Keep these rules when changing anything that stores an account id.
- The app shows the user their own account id (from `auth_ok`), to quote when writing to support. It is never
  shown to anyone else and never saved on the phone.
- **Accounts not signed in to for 12 months are deleted automatically** (`INACTIVE_ACCOUNT_MONTHS`), every hour,
  by the same code as `delete_account`. The privacy policy and the terms state the period.

## Messages (v1)

- **Text only.** No images, voice messages or links in v1. Reject or strip links.

## Privacy and storage

- Chat history is stored **only on the user's device**.
- The server **relays** messages and **never stores message content**: not in a database, log file or analytics.
  The one exception is reported messages (below).
  Do not log message bodies, even in debug builds.
- A **report** sends **only the reported chat** to the server, and nothing else from the user's history.
- **Reported messages are the only chat text the server ever stores**, and only after a user reports.
  They are kept **90 days** (`REPORT_RETENTION_DAYS`), then the text is deleted. **This must appear in the
  privacy policy.** Only messages the server can verify (HMAC seal, see `docs/protocol.md` section 7) are kept.
- Server data **persists in PostgreSQL** (`DATABASE_URL`): accounts, blocks, suspensions, reports, and the text of
  reported messages in `report_messages`. There are **no chat or message tables**; do not add any. Schema:
  `server/src/db/schema.ts`, migrations in `server/drizzle/` (`npm run db:migrate`). Without `DATABASE_URL` the
  server keeps everything in memory (development only). Never log `DATABASE_URL` or a database error message:
  database errors are logged as codes only.

## Message safety

Check every message in this order:
1. A **local Arabic / Iraqi-dialect word list**, checked first (fast, offline).
2. The **OpenAI Moderation API** (free endpoint).

- If a message shows **self-harm** signals, show the user **help resources** (e.g. support lines).
  Do not just block the message silently.
- **Privacy note:** message text is sent to the **OpenAI Moderation API** for safety checks (text only,
  with no account id). **This must appear in the privacy policy.** The server still never stores or logs it.
- The filter lives in `server/src/safety/`; the word lists are in `server/src/safety/lists/`. How it
  behaves is described in `docs/protocol.md` (section "The safety filter").

## Report, block, ban

- **Report** and **block** must be available in **every** chat.
- **Repeated confirmed reports ban the device.**
- Server rules today: reporting also blocks; a block is never revealed to the partner. Admin routes exist only
  with `ADMIN_TOKEN`.
- Automatic suspension: 3 different reporters within 24 hours whose reports carry evidence (at least one verified
  message written by the reported account), or one 'minor' report with such evidence. Reports without evidence
  never suspend; a 'minor' report without evidence is flagged as priority for admin review.
- Wrong admin tokens are limited per IP address (10 in 15 minutes, then 429 for every admin request from that
  address). The address is used in memory only and never logged.

## Secrets

- Secrets (API keys, tokens, signing keys) go **only** in `.env` files, which are git-ignored.
- **Never commit secrets.** Commit a `.env.example` with placeholder values instead.
- The Android upload keystore (`*.jks`) lives outside the repository; `app/android/key.properties` is git-ignored.
  Release builds are signed only with that key, never the debug key (`docs/release.md`).
