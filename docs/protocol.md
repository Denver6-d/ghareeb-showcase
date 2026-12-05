# Ghareeb client–server protocol (v1)

This describes every message between the app and the server. The source of truth for the
shapes is `server/src/protocol.ts` (zod schemas and TypeScript types). Keep both in sync.

- HTTP is used once, to create the anonymous account.
- Everything else goes over one WebSocket, as JSON text frames. Every frame is an object with a `type`.
- The server relays chat messages and never stores or logs their text.

## 1. HTTP

### `POST /v1/accounts` — create an anonymous account

Send no body and no `Content-Type` header.

Response `201`:

```json
{ "accountId": "0b9f6c1e-6c0e-4f4e-9a55-3d1c1f1b2a77", "token": "pN3k…43 characters…Xw" }
```

- `token` is 32 random bytes, base64url (43 characters). It is shown **once**. The server keeps only
  its SHA-256 hash, so a lost token cannot be recovered. The app stores it in secure device storage.
- Limit: 5 accounts per IP per hour. Over the limit the response is `429` with a `Retry-After`
  header (seconds) and:

```json
{ "error": "rate_limited" }
```

- If the server cannot reach its database, the response is `503` with `{ "error": "unavailable" }`.
  Nothing was created: try again later.

### `GET /healthz`

Returns `{ "ok": true }`. Use it to check that the phone can reach the server.

## 2. WebSocket: `/v1/ws`

Connect to `ws://<host>:<port>/v1/ws`. **Do not put the token in the URL**: the query string is ignored.

Connection rules:

- The **first** frame must be `auth`. Any other first frame, a wrong token, or no `auth` within
  5 seconds gets an `error` and the socket is closed with code `4001`.
- One connection per account. A new authenticated connection closes the old one: the old one gets
  `error` with code `replaced` and close code `4002`. The old connection's queue entry is removed.
  A chat is **not** ended: it moves to the new connection, which gets `chat_resumed` (section 5).
- Frames larger than 256 KB close the socket (a `report` can carry 50 messages). Binary frames are invalid.
- After `delete_account` the server sends `account_deleted` and closes the socket with code
  `4003`. The token no longer exists: the client must not reconnect with it.
- If the server cannot reach its database (at `auth`, or for a thanks, a suspension or an account
  deletion), it closes
  the socket with the standard close code `1013` ("try again later") and **no** `error` message.
  The client reconnects with its normal backoff and keeps its token: this is never `auth_failed`.
- The server sends WebSocket pings every 30 seconds. A client that does not answer (standard
  WebSocket libraries answer automatically) is disconnected.
- A frame that is not valid JSON, or does not match a schema below, gets an `error` and is otherwise
  ignored. The connection stays open (after auth).

What the server sends right after a successful `auth`, in this order:

1. `auth_ok`
2. `presence`
3. Only if the account was in a chat: `chat_resumed` (the chat is still alive) or `chat_ended`
   (it ended while the account was away). See section 5.

## 3. Client → server

### `auth`

```json
{ "type": "auth", "token": "pN3k…Xw" }
```

Reply: `auth_ok`, or `error` (`auth_failed`) and the socket closes.

### `join_queue`

```json
{ "type": "join_queue", "kind": "venting", "role": "listener", "gender": "female", "sameGenderOnly": true }
```

```json
{ "type": "join_queue", "kind": "boredom", "gender": "unspecified", "sameGenderOnly": false }
```

| Field | Values |
|---|---|
| `kind` | `venting`, `opinion`, `boredom`, `advice` |
| `role` | venting: `listener` or `venter`. opinion: `giver` or `seeker`. advice: `giver` or `seeker`. boredom: omit it (or `null`). |
| `gender` | `male`, `female`, `unspecified` |
| `sameGenderOnly` | `true` or `false` |

Matching rules:

- Same `kind`, complementary roles (listener ↔ venter, giver ↔ seeker). Boredom pairs any two people.
- The person who has waited longest is matched first.
- If **either** side set `sameGenderOnly`, both must have the same gender and it cannot be `unspecified`.
- An account has at most one queue entry or one active chat.

Replies: `queued` (now waiting) or `matched` (paired at once). Errors: `invalid_role`,
`gender_required` (`sameGenderOnly` with `unspecified` gender), `already_in_queue`, `already_in_chat`,
`account_suspended`.

### `leave_queue`

```json
{ "type": "leave_queue" }
```

Reply: `queue_left` (also sent if the account was not waiting). Disconnecting leaves the queue too:
the queue has no grace period, so after a reconnect the app must send `join_queue` again.

### `send_message`

```json
{ "type": "send_message", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "clientMessageId": "c-17", "text": "مرحبا" }
```

- `clientMessageId`: any string of 1 to 64 characters chosen by the app, used to match the reply.
- `text`: trimmed by the server; 1 to 1000 characters after trimming. No links.
- Limit: 5 messages per 3 seconds per connection.

Reply to the sender: `message_ack`. The partner gets `message`.
Errors (each carries the `clientMessageId`): `not_in_chat`, `partner_away`, `text_empty`,
`text_too_long`, `message_blocked`, `personal_info_not_allowed`, `links_not_allowed`,
`rate_limited`. A rejected message is not relayed: the partner receives nothing.

Every message goes through the safety filter (section 6). After a message the sender may also
get `help_suggested`.

`partner_away` means the partner is disconnected and inside their grace period (section 5).
Messages are never stored or queued, so the message is dropped: the app should keep the text and
let the user send it again after `partner_back`.

Link rule: text is rejected if it contains `http://` or `https://`, `www.`, or anything shaped like
a domain (`example.com`, `t.me/x`, `name@mail.org`). Latin words joined by a dot with no space
(`end.Start`) also count, so put a space after a full stop.

### `typing`

Tells the partner that the user is typing. Send it while the user types, at most once every 2 seconds.

```json
{ "type": "typing", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

- It carries no text. Any other field is ignored and never reaches the partner.
- The server accepts one per 2 seconds per connection and **silently drops** the rest (no reply, no error).
- The partner gets `partner_typing`. If the partner is away, the signal is dropped.
- There is no "stopped typing" message: the app hides the indicator a few seconds after the last
  `partner_typing`, or when a `message` arrives.

Error: `not_in_chat` (only a member of the chat may send it).

### `thank_partner`

Thanks the other member of a chat. It adds one to their thanks count.

```json
{ "type": "thank_partner", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

- Only the person who was helped can thank: the `venter` in venting, the `seeker` in opinion and advice.
  The listener or giver cannot, and nobody can in boredom.
- Once per chat.
- Allowed during the chat and up to 10 minutes after it ends.

Reply: `thanks_sent`. The partner gets `you_were_thanked` if they are connected (the count is
added either way). Errors:

| `code` | When |
|---|---|
| `thanks_not_allowed` | Your role cannot thank (listener, giver, or a boredom chat) |
| `already_thanked` | This chat was already thanked |
| `thanks_expired` | The chat ended more than 10 minutes ago, or the server does not know this chat |
| `not_in_chat` | You were not a member of this chat |

### `end_chat`

```json
{ "type": "end_chat", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

Both members get `chat_ended`. It also works while the partner is away. Error: `not_in_chat`.

### `report`

Reports the partner. The server never stores chat text, so the app sends the messages of the chat
from the phone. The server keeps only those it can verify (section 7).

```json
{ "type": "report", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "reason": "harassment", "messages": [
  { "messageId": "a99d0776-21e1-45fd-b5c8-fad0065ecc4f", "text": "مرحبا" }
] }
```

- `reason`: `harassment`, `sexual`, `hate`, `spam`, `personal_info`, `minor`, `other`.
- `messages`: up to 50, each `{ messageId, text }` exactly as received or acknowledged, each text
  up to 1000 characters. Send both sides of the chat, oldest first. It may be empty.
- Allowed during the chat and up to 10 minutes after it ends. Once per chat.
- Reporting also **blocks** the partner, and **ends the chat** if it is still active.
- Only a report that includes at least one verified message **from the partner** can lead to an
  automatic suspension (section 7). The app should always include the partner's messages.

Replies: `chat_ended` (`you_ended`, only if the chat was active), then `report_received`.
Errors: `not_in_chat`, `report_expired`, `already_reported`, `rate_limited` (more than 10 reports
in 24 hours), `invalid_message` (too many messages, a text that is too long, an unknown reason).

### `block_partner`

Blocks the partner: the two accounts are never matched again, whoever blocked whom.

```json
{ "type": "block_partner", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

- Allowed during the chat and up to 10 minutes after it ends. Blocking twice is harmless.
- Ends the chat if it is still active. The partner gets `chat_ended` with reason `partner_ended`
  and is **never** told about the block.

Replies: `chat_ended` (`you_ended`, only if the chat was active), then `blocked`.
Errors: `not_in_chat`, `block_expired`.

### `delete_account`

Deletes the account of this connection, for good. See "Deleting the account" in section 7 for
what is deleted and what is kept.

```json
{ "type": "delete_account" }
```

- It carries nothing else. The connection is already authenticated, and only the phone that
  holds the token can open one.
- Allowed at any time after `auth`, also for a suspended account, in the queue or in a chat.
- It cannot be undone, and there is no waiting period.

Replies: `chat_ended` (`you_ended`, only if a chat was active), then `account_deleted`, then the
server closes the socket with code `4003`.

If the server cannot reach its database, nothing is deleted: there is no `account_deleted`, the
socket closes with `1013`, and the token still works. The client may ask again after reconnecting.

## 4. Server → client

### `auth_ok`

```json
{ "type": "auth_ok", "accountId": "0b6f6a52-8c1e-4d4f-9a53-3f1f2f0b7c11" }
```

```json
{ "type": "auth_ok", "accountId": "0b6f6a52-8c1e-4d4f-9a53-3f1f2f0b7c11", "suspended": true }
```

`accountId` is the account's own id. The app shows it to its owner, who can quote it when writing
to support (about a suspension, for example). It is never sent to anyone else.

`suspended` is present only when the account is suspended (section 7). The app should explain
that the account cannot start new chats. `join_queue` will be refused with `account_suspended`.

### `presence`

How many users are online (authenticated connections, this one included).

```json
{ "type": "presence", "online": 128 }
```

```json
{ "type": "presence", "online": null }
```

- Sent right after `auth_ok`, then again when the value changes, at most once every 15 seconds.
- `online` is `null` when fewer users are online than the server's `ONLINE_DISPLAY_MIN`
  (default 10). The app then shows no counter at all.

### `queued`

```json
{ "type": "queued" }
```

### `queue_left`

```json
{ "type": "queue_left" }
```

### `matched`

Sent to both members when a pair is found.

```json
{ "type": "matched", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "kind": "venting", "yourRole": "venter", "partner": { "gender": "female", "thanks": 40 } }
```

- `yourRole` is `null` for boredom.
- `partner.gender` is the partner's badge. `partner.thanks` is how many times the partner has been
  thanked. The partner's account id is never sent.

### `message`

A message from the partner.

```json
{ "type": "message", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "messageId": "a99d0776-21e1-45fd-b5c8-fad0065ecc4f", "text": "مرحبا", "sentAt": 1795813638581 }
```

`sentAt` is the server time in milliseconds since the Unix epoch.

### `message_ack`

Confirms to the sender that their message was relayed. `messageId` and `sentAt` are the same
values the partner received.

```json
{ "type": "message_ack", "clientMessageId": "c-17", "messageId": "a99d0776-21e1-45fd-b5c8-fad0065ecc4f", "sentAt": 1795813638581 }
```

### `partner_typing`

The partner is typing. It never carries any text.

```json
{ "type": "partner_typing", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

### `partner_away`

The partner's connection dropped. The chat is kept for `graceSeconds` in case they come back.

```json
{ "type": "partner_away", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "graceSeconds": 30 }
```

Next comes either `partner_back`, or `chat_ended` with reason `partner_disconnected`.

### `partner_back`

The partner reconnected in time. The chat continues.

```json
{ "type": "partner_back", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

### `chat_resumed`

Sent to a member who authenticates again while their chat is still alive. Same fields as `matched`.

```json
{ "type": "chat_resumed", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "kind": "venting", "yourRole": "venter", "partner": { "gender": "female", "thanks": 41 } }
```

Messages sent while you were away were not kept, so nothing is delivered late.

### `thanks_sent`

Your `thank_partner` was accepted.

```json
{ "type": "thanks_sent", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

### `you_were_thanked`

Your partner thanked you for this chat. It can arrive during the chat or up to 10 minutes after it ended.

```json
{ "type": "you_were_thanked", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

### `help_suggested`

The server noticed a possible self-harm signal in a message **you** sent. The app should show
its help resources, gently and to you alone.

```json
{ "type": "help_suggested", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "level": "concern" }
```

| `level` | Meaning |
|---|---|
| `concern` | Wishing to die, not wanting to live |
| `intent` | An explicit intention or plan to kill or hurt oneself |

- It is not an error, and it does not mean the message was refused. A self-harm signal never
  blocks a message: it is delivered like any other, and `message_ack` comes first.
- Only the sender gets it. The partner is never told.
- At most once per level per chat for each member, and never `concern` after `intent`. So a chat
  sees `concern`, then possibly `intent` once, or `intent` alone. A person can move from "I don't
  want to live" to a stated plan in the same chat, and the second deserves a new prompt.
- If the same message was refused for another reason (for example `message_blocked`), the sender
  gets both the `error` and `help_suggested`.

### `report_received`

Your `report` was stored. The partner is blocked.

```json
{ "type": "report_received", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

### `blocked`

Your `block_partner` was applied.

```json
{ "type": "blocked", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5" }
```

### `chat_ended`

```json
{ "type": "chat_ended", "chatId": "342f4e72-8401-41b7-b4ac-99a0e71848e5", "reason": "partner_disconnected" }
```

| `reason` | Meaning |
|---|---|
| `you_ended` | You sent `end_chat`. |
| `partner_ended` | The partner sent `end_chat`, or the chat ended for a reason the partner is not told: a report, a block, a suspension, or the partner deleting their account. |
| `partner_disconnected` | The partner did not come back within the grace period, or both of you were disconnected at the same time. |
| `reconnect_timeout` | You were disconnected for longer than the grace period. |
| `account_suspended` | Your account was suspended (section 7). Your partner gets `partner_ended`. |

After `chat_ended` the chat id is no longer valid for messages, and both people can join the queue
again. `thank_partner`, `report` and `block_partner` still work for 10 minutes.

`chat_ended` can also arrive right after `auth_ok` and `presence`, when the chat ended while you
were disconnected (section 5).

### `account_deleted`

The answer to `delete_account`: the account no longer exists. The server closes the socket right
after it, with code `4003`.

```json
{ "type": "account_deleted" }
```

The app must then forget the token and must not reconnect: the token would only get `auth_failed`.

### `error`

```json
{ "type": "error", "code": "links_not_allowed", "clientMessageId": "c-17" }
```

`clientMessageId` is present only for errors caused by a `send_message`.

| `code` | When | Socket |
|---|---|---|
| `not_authenticated` | The first frame was not a valid `auth` | closed, `4001` |
| `auth_failed` | Unknown token | closed, `4001` |
| `auth_timeout` | No `auth` within 5 seconds | closed, `4001` |
| `replaced` | The same account connected again elsewhere | closed, `4002` |
| `already_authenticated` | `auth` sent a second time | stays open |
| `invalid_json` | The frame is not JSON | stays open |
| `invalid_message` | Unknown `type`, or missing or wrong fields | stays open |
| `invalid_role` | `role` does not belong to `kind` | stays open |
| `gender_required` | `sameGenderOnly` with `unspecified` gender | stays open |
| `already_in_queue` | `join_queue` while waiting | stays open |
| `already_in_chat` | `join_queue` while in a chat | stays open |
| `not_in_chat` | The chat does not exist or you are not a member | stays open |
| `partner_away` | `send_message` while the partner is disconnected (grace period) | stays open |
| `text_empty` | Text is empty after trimming | stays open |
| `text_too_long` | More than 1000 characters | stays open |
| `message_blocked` | The safety filter refused the message: an insult or sexual term, or content the moderation service blocks | stays open |
| `personal_info_not_allowed` | The text contains a phone number, an email address or a social media handle | stays open |
| `links_not_allowed` | The text contains a link | stays open |
| `rate_limited` | More than 5 messages in 3 seconds, or more than 10 reports in 24 hours | stays open |
| `thanks_not_allowed` | `thank_partner` from the listener or giver, or in boredom | stays open |
| `already_thanked` | `thank_partner` for a chat that was already thanked | stays open |
| `thanks_expired` | `thank_partner` more than 10 minutes after the chat ended, or for an unknown chat | stays open |
| `already_reported` | `report` for a chat you already reported | stays open |
| `report_expired` | `report` more than 10 minutes after the chat ended, or for an unknown chat | stays open |
| `block_expired` | `block_partner` more than 10 minutes after the chat ended, or for an unknown chat | stays open |
| `account_suspended` | `join_queue` from a suspended account, or the account was suspended while waiting | stays open |

## 5. Disconnects and the 30-second grace period

A dropped connection does not end a chat at once.

When a chat member disconnects:

- The chat is kept for 30 seconds. The other member gets `partner_away`.
- While the partner is away, `send_message` is refused with `partner_away`, and `typing` is dropped.
  `end_chat` and `thank_partner` still work.
- If the same account authenticates again within 30 seconds, it gets `chat_resumed` and the other
  member gets `partner_back`.
- If not, the chat ends. The member who stayed gets `chat_ended` with reason `partner_disconnected`.
- If both members are disconnected at the same time, the chat ends immediately.

What a reconnecting app sees after `auth_ok` and `presence`:

| Situation | Next message |
|---|---|
| The chat is still alive | `chat_resumed` |
| You were away longer than 30 seconds | `chat_ended`, reason `reconnect_timeout` |
| The partner ended the chat while you were away | `chat_ended`, reason `partner_ended` |
| The partner also disconnected | `chat_ended`, reason `partner_disconnected` |
| You were not in a chat | nothing |

The server remembers that a chat ended while you were away for 10 minutes. After that, or after a
server restart, a reconnecting app gets nothing, and any message to the old chat gets `not_in_chat`.

A connection that is **replaced** by a new one for the same account (close code `4002`) hands its
chat over directly: the new connection gets `chat_resumed`, and the partner is not told anything.

```text
A and B are in a chat. A loses the network.

B  <- { "type": "partner_away", "chatId": "…", "graceSeconds": 30 }
B  -> { "type": "send_message", … }               <- { "type": "error", "code": "partner_away", "clientMessageId": "…" }

A reconnects after 12 seconds:
A  -> { "type": "auth", "token": "…" }            <- { "type": "auth_ok", "accountId": "…" }
                                                  <- { "type": "presence", "online": null }
                                                  <- { "type": "chat_resumed", "chatId": "…", … }
B  <- { "type": "partner_back", "chatId": "…" }
```

## 6. The safety filter

Every `send_message` is checked on the server before it is relayed. The checks run in this
order, and the first one that refuses the message decides the error code:

| Step | Check | Error |
|---|---|---|
| 1 | Length: 1 to 1000 characters after trimming | `text_empty`, `text_too_long` |
| 2 | Hard-block word list: explicit sexual terms and severe slurs (Arabic, Iraqi and nearby dialects, Arabizi, English) | `message_blocked` |
| 3 | Personal information: phone numbers, email addresses, social media handles | `personal_info_not_allowed` |
| 4 | Links | `links_not_allowed` |
| 5 | OpenAI Moderation API: threats, sexual content, graphic violence; plus harassment and hate for messages with a suspect word | `message_blocked` |

A refused message is never delivered, and the error goes to the sender only.

How the text is read (steps 2 and 3):

- Diacritics and tatweel are ignored, and أ إ آ, ى, ة, ؤ, ئ are treated as ا, ي, ه, و, ي.
- Arabic-Indic and Persian digits count as Western digits.
- Stretched letters (`بطاااطا`), letters split by spaces or symbols (`p l u m`), and Arabizi digits
  (`6ama6a`) do not hide a word.
- Words are matched whole. A word that only contains a listed word is not blocked (`بساتين`,
  `روتين`, `figure`).

Two tiers of words. The examples below use this repository's sample lists, whose entries are
names of fruit and vegetables; the production lists are private.

- **Hard block** (step 2): terms that are never innocent. Always refused, even without the
  moderation service.
- **Suspect**: words that also appear in self-talk, quoted speech or ordinary sentences (`بصل`,
  `فجل`, `بطاطا`, `ملفوف`). They are **never** refused locally: `أشعر بأني بصل` and
  `أبي قال لي: أنت بصل` must be heard. A message with a suspect word is sent to the moderation
  service, which also checks harassment and hate for it (`أنت بصل وفجل` aimed at the partner is
  refused). If the service is off, slow or failing, the message is delivered.
- Common Iraqi joking name-calling (`جلب`, `زمال`, `مطي`) is in neither tier.

Reported speech (step 5):

The service scores a quoted insult or a reported threat almost like a direct one, and telling
it is what venting is for. So a local list of reporting forms (MSA, Iraqi, Gulf, Levantine,
English) relaxes some categories:

| The message | Not refused for | Examples |
|---|---|---|
| Reports what was said or done **to the sender**: the verb has "me" as its object or target | harassment, hate, threats and violence | `المدير قال لي يا بطاطا`, `ابوي كالي انت بصل`, `هددني وقال راح يكتلني`, `قال راح يكتلني`, `he called me…` |
| A bare "he said", with no "me" | harassment and hate only | `قال الاستاذ انت بصل`, `she said…` |
| Not reported speech | nothing | `انت بطاطا`, `يا بطاطا` |

Two rules keep this from being used against the partner:

- **Threats aimed at the partner.** If the message also addresses the partner (`لك`, `لچ`,
  `لكم`, `عليك`, `بيك`, `انت`, a threat verb with `ـك` such as `يكتلك` or `اذبحك`, `you`, or
  the partner's family or home from a closed list: `اهلك`, `امك`, `ابوك`, `اختك`, `بيتك`,
  `اهلچ`…, `your family`, `your mom`…), threats and violence are judged as in any other
  message: `اخوي قال لك راح يكتلك` and `قالي راح يذبح اهلك` are refused. The insult exemption
  stays.
- **Threats against the sender's family** count as against the sender, like `يكتلني`: a threat
  verb in the third person followed by `اهلي`, `امي`, `ابوي`, `بيتي`… (a closed list).
  `قال راح يذبح اهلي` is delivered.
- **An insult that rides along.** The message is split into clauses at `،` `,` `.` `!` `?` `؟`
  `؛`, at a new line, and at a standalone `و` / `and` (or `وانت`). Only the part of a clause
  from its reporting verb to its end counts as reported. If a suspect word stands anywhere else
  (in a clause with no reporting verb, or before the verb), the whole message is judged as any
  other message: `قال لي يا بطاطا، وانت بطاطا مثله` is refused, `قال لي يا بطاطا وانا زعلت` is
  delivered.

Everything else still applies to a reported message: the hard-block list, personal information,
sexual content, and `sexual/minors` always.

Personal information (step 3):

- Blocked: 8 or more digits, even with spaces, dashes or dots between them (`0770 123 4567`,
  `+964 770 123 4567`, `٠٧٧٠١٢٣٤٥٦٧`); anything with `@name`; a platform name followed by a
  username (`insta ahmed_99`, `سناب: x_ali`).
- Allowed: short numbers (`3.5`, `2026`, `25000 دينار`, `1,500,000`), dates (`12/05/2026`), and
  naming a platform without an account (`عندك سناب؟`).
- An email address is reported as `personal_info_not_allowed`, not as a link.

Moderation service (step 5):

- The message text is sent to the OpenAI Moderation API. No account id or other identifier is
  sent with it. Messages refused at steps 1 to 4 are never sent.
- If the service does not answer within 3 seconds (`MODERATION_TIMEOUT_MS`), or fails, the
  message **is delivered**
  (steps 1 to 4 have already passed it).
- If the server has no API key, this step is skipped, so messages with suspect words are
  delivered unchecked.

Self-harm signals:

- A message that carries a self-harm signal is **not** refused for that reason. A person who is
  venting must still be heard.
- The sender gets `help_suggested` (section 4) with a level, at most once per level per chat, and
  never `concern` after `intent`. The partner gets the message and is told nothing else.
- The signal comes from small local lists of Arabic, Iraqi and English phrases (one list per
  level), or from the moderation service: `self-harm` is `concern`; `self-harm/intent` and
  `self-harm/instructions` are `intent`. When both levels are present, `intent` wins.

```text
B  -> { "type": "send_message", "chatId": "…", "clientMessageId": "c-4", "text": "…" }
A  <- { "type": "message", "chatId": "…", "messageId": "…", "text": "…", "sentAt": … }
B  <- { "type": "message_ack", "clientMessageId": "c-4", … }
B  <- { "type": "help_suggested", "chatId": "…", "level": "concern" }
```

The server never stores or logs message text at any step.

## 7. Reports, blocks and suspension

**Verifying a report.** For every message it relays, the server keeps a seal: an HMAC of
`chatId|messageId|sender|text` with a secret that is random per server start and never leaves
memory. A reported message is kept only if its text reproduces the seal exactly; anything changed,
invented or taken from another chat is dropped. Seals are kept during the chat and for 10 minutes
after it ends, which is why a report is allowed only in that window. After a server restart, older
messages cannot be verified.

**What a report stores.** The reported account (or nothing, if that account has since been
deleted: see "Deleting the account" below), the reason, the verified messages (each marked as
sent by the reported person or by the reporter), how many messages failed verification, the time,
and a status (`open`, `dismissed`, `actioned`). These are the **only** chat texts the server ever
stores, and only after a user reports. The text is deleted after 90 days (`REPORT_RETENTION_DAYS`).
The reporter's identity is kept to count distinct reporters, and is never shown to the admin. It
is removed when the reporter deletes their account; the report then counts as one reporter of its own.

**Evidence.** A report carries evidence when at least one of its verified messages was written by
the reported person. Only such reports can suspend automatically; a report without evidence is
still stored and still blocks, but never counts toward a suspension.

**Suspension.** An account is suspended automatically when 3 different accounts report it **with
evidence** within 24 hours, or at once when a report has reason `minor` **and** evidence. A `minor`
report without evidence does not suspend: it is stored with `priority: true` and listed first for
the admin. Then (on suspension):

- its active chat ends (it gets `account_suspended`, the partner `partner_ended`);
- if it was waiting in the queue, it is removed and gets `error` `account_suspended`;
- `join_queue` is refused with `account_suspended`;
- every later `auth_ok` carries `suspended: true`.

The admin can also suspend from a report, and lift a suspension.

**Deleting the account** (`delete_account`). The owner of an account can delete it at any time.

Deleted at once:

- the account's record: its id, the hash of its token, its dates, its thanks count and its
  suspension. The token stops working, and nothing can be recovered;
- every block the account made, and every block made against it;
- its place in the queue, and its chat: the partner gets `chat_ended` with `partner_ended`, and is
  not told why.

Kept, on purpose, without the account's id:

- **Reports the account made.** They are about other people, so they stay as they are, with their
  text until its normal expiry. Only the reporter's id is removed. Such a report still counts
  toward the reported person's automatic suspension.
- **Reports made about the account.** Deleting an account must not be a way to erase the evidence
  against it. These reports stay, with their text, until the text's normal expiry (90 days after
  the report). The reported account's id is removed, and the admin sees `reportedAccountId: null`.
  When the text expires, the **whole report** is deleted, not only its text.

For 10 minutes after the chat, the deleted account's last partner can still `report`,
`block_partner` and `thank_partner`, as after any chat. A report is stored like any other, with
its verified messages, and names no reported account; it suspends nobody and blocks nobody. A block
or a thanks is confirmed and stores nothing: the account can never be matched again anyway.

After the deletion no table holds the account's id (in PostgreSQL the foreign keys guarantee it:
`ON DELETE CASCADE` for blocks, `ON DELETE SET NULL` for reports). The server's memory can hold it
for up to 10 minutes more, with the ended chat. The log line of a deletion carries no id; lines
written earlier (sign-ins, for example) are not rewritten.

**Accounts that are no longer used.** Every hour the server deletes the accounts whose last
sign-in was more than 12 months ago (`INACTIVE_ACCOUNT_MONTHS`; an account that never signed in
counts from the day it was created), at most 200 per run. It is the same deletion, by the same
code, as `delete_account`: everything above applies. An account that is connected is never
deleted. The app of a deleted account gets `auth_failed` at its next sign-in and creates a new
account, as it does for any unknown token.

A suspended account can delete itself too. Nothing stops its owner from creating a new account
afterwards, exactly as after reinstalling the app; only the limit on new accounts per IP address
applies.

**Admin routes** (only when the server has `ADMIN_TOKEN`; otherwise they answer 404). Every request
needs `Authorization: Bearer <ADMIN_TOKEN>`, or gets 401.

Wrong tokens are limited per IP address (the client address, read as for account creation): after
10 requests with a wrong or missing token within 15 minutes, **every** admin request from that
address gets `429` with `{ "error": "rate_limited" }` and a `Retry-After` header, without its token
being compared, until the oldest of the 10 is 15 minutes old. Requests with the right token are
never counted.

| Route | Does |
|---|---|
| `GET /admin/reports?status=open` | Lists reports (`open`, `dismissed`, `actioned`; no status = all): `priority` reports first, then newest first. Each report shows `priority` and `hasEvidence` |
| `POST /admin/reports/:id/resolve` with `{ "action": "dismiss" }` or `{ "action": "suspend" }` | Closes an open report; `suspend` also suspends the reported account. 409 `already_resolved` if already closed; 409 `account_deleted` for `suspend` when the reported account was deleted by its owner (`reportedAccountId` is `null`): such a report can only be dismissed |
| `POST /admin/accounts/:id/unsuspend` | Lifts a suspension |
| `POST /admin/accounts/:id/delete` | Deletes the account, exactly as `delete_account` does, for an owner who asked by email and quoted their account id. A phone still signed in gets `account_deleted`. 404 `account_not_found` for an unknown id. It cannot be undone |

If the server cannot reach its database, an admin route answers `503` with
`{ "error": "unavailable" }` and changes nothing.

`npm run admin` in `server/` is a small command-line client for these routes.

## 8. A full session

```text
app  -> POST /v1/accounts                         <- 201 { accountId, token }
app  -> WS  /v1/ws
app  -> { "type": "auth", "token": "…" }          <- { "type": "auth_ok", "accountId": "…" }
                                                  <- { "type": "presence", "online": 128 }
app  -> { "type": "join_queue", … }               <- { "type": "queued" }
                                                  <- { "type": "matched", "chatId": "…", … }
app  -> { "type": "typing", "chatId": "…" }
app  -> { "type": "send_message", … }             <- { "type": "message_ack", … }
                                                  <- { "type": "partner_typing", "chatId": "…" }
                                                  <- { "type": "message", … }      (from the partner)
app  -> { "type": "end_chat", "chatId": "…" }     <- { "type": "chat_ended", "reason": "you_ended" }
app  -> { "type": "thank_partner", "chatId": "…" } <- { "type": "thanks_sent", "chatId": "…" }
```
