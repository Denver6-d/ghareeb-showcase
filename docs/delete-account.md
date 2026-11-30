---
title: Delete your account
description: How to delete your Ghareeb account and its data, in the app or by email, and what is kept.
lang: en
permalink: /delete-account/
alternate: /ar/delete-account/
---

[العربية]({{ '/ar/delete-account/' | relative_url }})
{: .effective}

This page explains how to delete your account in **Ghareeb** (غريب), the anonymous chat app, and
what happens to your data. The full details are in the
[privacy policy]({{ '/privacy/' | relative_url }}).

## In the app
{: #in-the-app}

1. Open Ghareeb.
2. Open the **Account** tab.
3. Choose **Delete my account**, and confirm.

If your account is suspended, the same button is on the screen you see when you open the app.

The deletion happens at once and cannot be undone. You need an internet connection.

## Without the app
{: #without-the-app}

If you cannot open the app, write to
[ghareebapp6@gmail.com](mailto:ghareebapp6@gmail.com) and include your **account ID**. The app
shows it in the Account tab, with a button to copy it. We then delete the account exactly as the
app would.

Please know the limit: an account has no name, email address or phone number, so the account ID
is the only way we can tell which account is yours. If you no longer have it, we cannot find your
account. It is then deleted automatically: every account is deleted 12 months after its last
sign-in.

## What is deleted
{: #what-is-deleted}

- Your account record on our server: the random account id, the hash of your token, the date
  the account was created, the date of your last sign-in, your thanks count and any suspension.
- Every block you made, and every block made against you.
- In the app, on your phone: your account token, your saved chats and all your settings.

Our server never stored your chats, so there are none to delete there. The one exception is a
chat that was reported: see below.

## What is kept, and for how long
{: #what-is-kept}

- **Reports.** A report is evidence about someone's behaviour, so deleting an account does not
  delete it. Your account id is removed from every report at once.
  - A report **about your account** is kept, with the messages of that chat, until 90 days
    after the report. Then the whole report is deleted.
  - A report **you made** about someone else is kept. The messages in it are deleted 90 days
    after the report.
- **Server logs.** Technical log lines written before the deletion (a sign-in, for example) hold
  the random account id, and no message text. They are kept by our hosting provider for as long
  as its log retention allows.
- For up to 10 minutes, the server's memory can still hold your id together with the chat you
  were just in, so that the other person can still report it.

## Deleting only your chats
{: #only-your-chats}

Your chats are saved only on your phone. To delete them without deleting your account, open the
**Chats** tab in the app and choose **Delete all**, or delete a single chat.
