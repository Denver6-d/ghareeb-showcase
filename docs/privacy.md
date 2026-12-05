---
title: Privacy policy
description: What the Ghareeb app and its server store, what they never store, and who else processes data.
lang: en
permalink: /privacy/
alternate: /ar/privacy/
---

Effective date: 30 November 2026 · [العربية]({{ '/ar/privacy/' | relative_url }})
{: .effective}

Ghareeb is an Android app for anonymous text chats between two adults. This policy says what the
app and its server do with data. It describes how the software works today, and each statement
was checked against the source code. The code is published, except the lists of words used for
moderation.

<div class="summary" markdown="1">

**In short**

- You give no name, email address or phone number. Your account is a random id.
- Your chats are saved only on your phone, encrypted, and you can delete them.
- The server passes messages on and does not store them. The one exception: when a chat is
  reported, its messages are stored for 90 days so the report can be reviewed.
- Each message is checked automatically before delivery. Part of that check is done by OpenAI,
  which receives the text of the message and nothing about you.
- No ads, no analytics, and no selling or sharing of data for advertising.
- You can delete your account in the app at any time. An account that is not used for 12 months
  is deleted automatically. See [Your choices](#your-choices).

</div>

## Who we are

Ghareeb is made and run by an individual developer. It is not a company. For any question about
this policy or your data, write to [ghareebapp6@gmail.com](mailto:ghareebapp6@gmail.com).

## What stays on your phone

The app keeps these on your phone and nowhere else:

- **Your chat history.** Each chat is saved, as it happens, in a database on the phone that is
  encrypted with a random key. The key is kept in Android's secure storage (the Android Keystore).
  A saved chat holds its type, your role, the other person's gender badge, when it started and
  ended, how it ended, and the delivered messages. We have no copy. In the Chats tab you can
  delete one chat, use **Delete all**, or turn off **Save chats on this phone**.
- **Your account token.** A secret that proves to the server that the account is yours. It is
  kept in Android's secure storage.
- **Your settings.** That you confirmed you are 18 or older and accepted the rules, the gender you
  chose (or "prefer not to say"), the app language, and whether chats are saved.

Android's backup is turned off for the app, so none of this is copied to a cloud backup.
Uninstalling the app, or clearing its data, removes all of it from the phone.

The app asks for one Android permission: internet access. It does not read your contacts, your
location, your photos, your microphone or your camera.

## What our server stores

The server has a database with four kinds of records and nothing else.

**Your account.** It is created automatically the first time you enter the app. The server stores:

- a random account id;
- a one-way hash (SHA-256) of your account token. The token itself is not stored on the server;
- the date and time the account was created;
- the date (the day only, not the time) of your last sign-in. It is used for one thing: to
  delete accounts that are no longer used;
- how many times chat partners thanked you;
- whether the account is suspended, and since when.

The app shows you your account id (in the Account tab, and on the screen of a suspended account)
so that you can quote it when you write to us. It is shown to nobody else, and the app does not
save it on the phone.

**Blocks.** When you block someone, or report them (a report also blocks), the server stores your
account id, their account id and the time, so the two of you are not matched again. A block is
deleted when either of the two accounts is deleted.

**Reports.** See [Reports](#reports) below.

**Reported messages.** See [Reports](#reports) below.

The server does **not** store:

- the text of your chats (the one exception is a reported chat);
- a list of your chats, or who you talked to. A block or a report does link two account ids, as
  described above;
- your gender, the types of chat you choose, or your role in them;
- your IP address;
- your name, email address, phone number, contacts, location or any device identifier. The app
  never asks for these and never sends them.

## What the server handles but does not store

Some data passes through the server's memory while you use the app. It is not written to the
database, and it is gone when it is no longer needed or when the server restarts.

- **Messages.** The server receives each message, checks it (see
  [Automatic checks](#automatic-checks-and-openai)) and passes it to the other person. It does not
  store the text and does not write it to its logs.
- **Your chat choices.** When you look for a chat, the app sends the type of chat, your role, your
  gender badge and whether you asked for "same gender only". The server uses them to find a match.
  The other person sees your gender badge and your thanks count, and never your account id.
- **The chat itself.** While a chat is open, and for 10 minutes after it ends, the server
  remembers which two accounts were in it, so that you can still thank, report or block the other
  person. For the same time it keeps a cryptographic seal of each delivered message. A seal is
  not the text and cannot be turned back into it; it lets the server check that a reported message
  is genuine.
- **Your IP address.** When the app creates your account, the server uses your IP address to
  limit how many accounts one address can create (5 per hour). The address is held only in the
  server's memory. It is not written to the database or to our logs, and it is lost when the
  server restarts. Our server software does not use your IP address for anything else in the
  app. (Its one other use does not concern the app: wrong passwords for the administration tool
  are counted per IP address, in memory only, to stop guessing.) The companies that carry the
  connection do see it (see
  [Where the data is](#where-the-data-is-and-who-processes-it)).

## Server logs

The server writes technical log lines so that problems can be found. A log line holds the kind of
event and the time, and for some events a random account id, a chat id, the type of chat, or a
report id and its reason. Examples: "account created", "signed in", "matched", "chat ended".

The logs never hold message text, account tokens or IP addresses. The logs are kept by our hosting
provider, Render, for as long as its log retention for our plan allows.

When an account is deleted, the log line of the deletion holds no account id. Lines written
before it (a sign-in, for example) are not rewritten: they keep the random id until Render's
retention removes them.

## Reports
{: #reports}

Either person can report a chat while it is open and for 10 minutes after it ends. When a chat is
reported:

- The reporter's app sends the reason and the newest messages of **that chat only**, from both
  people, up to 50 messages. Nothing else from the reporter's history is sent.
- The server keeps only the messages it can verify as genuine (with the seals described above)
  and stores them with the report.
- The report record holds the reporter's account id, the reported account id, the chat id, the
  reason, the time and the status of the report.
- **The stored message text is deleted 90 days after the report.** The report record itself, without
  the text, is kept.

This means that anything you write in a chat can be stored on the server for 90 days if the other
person reports that chat.

**Reports and deleted accounts.** Deleting an account does not delete reports, because a report
is evidence about someone's behaviour:

- A report **you made** is about another person. It stays as it is, with the messages of that
  chat (yours too) until their 90 days end. Your account id is removed from it.
- A report **about you** stays, with its messages, until 90 days after the report. Deleting an
  account must not be a way to erase the evidence against it. Your account id is removed from
  the report at once, and when the 90 days end the whole report is deleted, not only its text.

Reports are read by the developer, to decide whether to suspend an account. The review tool does
not show who made the report.

## Automatic checks and OpenAI
{: #automatic-checks-and-openai}

Every message is checked automatically before it is delivered.

1. **On our server:** the length of the message, a list of words that are not allowed, and rules
   that stop phone numbers, email addresses, social media accounts and links.
2. **By OpenAI:** a message that passes the first step is sent to the
   [OpenAI Moderation API](https://developers.openai.com/api/docs/guides/your-data), which returns
   scores for categories such as harassment, hate, sexual content, violence and self-harm. A
   message that the first step stops is not sent to OpenAI.

What is sent to OpenAI: the text of that one message and the name of the moderation model. What is
not sent: your account id, your IP address (the request comes from our server, not from your
phone), your gender, or anything about the other person. Our server does not store OpenAI's
answer.

OpenAI processes the text under its own terms. For how OpenAI handles data sent to its API,
including how long it keeps it, read
[OpenAI's page on data controls](https://developers.openai.com/api/docs/guides/your-data).

**Self-harm.** If a message suggests that its writer may be thinking of harming themselves, the
app offers that person, and only that person, a screen with help. The other person is not told. The
server logs only that a help screen was suggested, with no account id and no chat id.

## Where the data is and who processes it
{: #where-the-data-is-and-who-processes-it}

- **[Render](https://render.com/privacy)** runs the server, in Frankfurt, Germany (EU).
  Connections to the server pass through Render's network, which includes
  [Cloudflare](https://www.cloudflare.com/privacypolicy/). These companies carry your connection,
  so they see your IP address, and they handle it under their own policies.
- **[Neon](https://neon.com/privacy-policy)** (part of Databricks) hosts the database, in
  Frankfurt, Germany (EU).
- **OpenAI** checks message text, as described above. OpenAI is a company in the United States, so
  the text may be processed outside the EU.
- **[GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)**
  hosts this website and the app download. GitHub may collect technical data, such as your IP
  address, when you visit or download. This website itself uses no cookies and no scripts.

We do not give your data to anyone else. We do not sell data, and we do not share it for
advertising.

## No ads, no analytics

The app shows no ads. It contains no analytics, no advertising and no tracking software, and it
does not build a profile of you.

## Adults only

Ghareeb is for people aged 18 or older. Before first use you must confirm that you are 18 or
older. We do not check your age in any other way, and we do not knowingly allow anyone under 18 to
use the app. When an account is reported as belonging to someone under 18, and the report holds at
least one genuine message written by that account, the account is suspended automatically.

## How long data is kept

| Data | Kept for |
|---|---|
| Chat history on your phone | Until you delete it, clear the app's data or uninstall the app |
| Text of reported messages | 90 days after the report, then deleted automatically |
| Report records (without text) | No automatic deletion. A report about a deleted account is deleted when its text is, 90 days after the report |
| Account record and blocks | Until you delete your account, or until 12 months after your last sign-in, when the account is deleted automatically |
| Chat members and message seals in the server's memory | Until 10 minutes after the chat ends, or until the server restarts |
| Server logs | As long as Render's log retention for our plan allows |

## Your choices
{: #your-choices}

- **Your chats:** delete one chat or all of them in the Chats tab, or turn saving off.
- **Deleting your account:** in the app, open the **Account** tab and choose **Delete my
  account**. A suspended account finds the same button on its screen. The app asks you to
  confirm, and then:
  - the server deletes your account record (the id, the token hash, the dates, the thanks count,
    the suspension) and every block you made or received. This happens at once and cannot be
    undone;
  - the app deletes your token, your chat history and all your settings from the phone, and
    returns to the welcome screen;
  - reports are kept as described under [Reports](#reports), without your account id;
  - for up to 10 minutes the server's memory can still hold your id together with the chat you
    were just in, so that the other person can still report it. Log lines written earlier are
    not rewritten (see Server logs).
- **Accounts that are no longer used:** an account that has not signed in for 12 months is
  deleted automatically. The server checks every hour, and deletes such an account exactly as if
  you had chosen "Delete my account": the account record and its blocks go, and reports are
  kept as described under [Reports](#reports), without the account id. If you open the app
  again after that, it creates a new account by itself; the chats saved on your phone are not
  touched, but the old account's thanks count and blocks are gone.
- **Uninstalling without deleting:** uninstalling the app, or clearing its data, removes your
  token, your history and your settings from the phone at once, but not the account record on
  the server. Only your phone had the token, so nobody can use that account again; what remains
  is a random id that is not linked to your name, your phone number or your device. It is
  deleted automatically 12 months after your last sign-in. To remove it at once, delete the
  account in the app before you uninstall.
- **Deleting by email:** if you cannot use the app, write to
  [ghareebapp6@gmail.com](mailto:ghareebapp6@gmail.com) and include your account id. We delete
  the account exactly as the app would. Please know the limit: an account has no name or email
  address, so without the account id we cannot tell which account is yours, and the id is shown
  only inside the app. Anyone who knows an account id can ask for that account to be deleted, so
  do not share yours.
- **Questions and other requests:** depending on where you live, the law may give you rights over
  your data, such as asking what is held about you. Write to us, and we will answer and do what we
  can within the limits explained here.

## Security

The app talks to the server only over encrypted connections (HTTPS and WSS). The server stores a
hash of your token and not the token. The review tool is protected by a secret that only the
developer has. No system is perfectly secure, and we cannot promise that nothing will ever go
wrong.

## Changes to this policy

When this policy changes, the new version is published on this page with a new effective date.
The app has no way to send you a notice about a change, so please look at this page from time to
time. The app links to it from the welcome screen, the Home screen and the Account tab.

## Contact

[ghareebapp6@gmail.com](mailto:ghareebapp6@gmail.com)
