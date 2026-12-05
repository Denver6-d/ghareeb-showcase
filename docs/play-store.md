# Publishing on Google Play: checklist

Nothing has been created on Google Play yet. This file is what to do on the day you publish, in
order, with the answer to every form already worked out from the code and the privacy policy.

- **Checked against Google's own pages on 30 November 2026.** Rules change: where a step says
  "verified", the source is in [Sources](#sources) at the end. Where it says "not verified",
  check it in Play Console when you get there.
- **Policy in force:** Developer Program Policy effective 29 October 2026.
- Play Console is in English and other languages; the names of its pages below are the English
  ones.

## 1. What is already done in this repository

| Needed by Google Play | Where it is | State |
|---|---|---|
| Target API level 36 (Android 16) for new apps | Flutter's default; read from the built APK: `targetSdkVersion 36`, `minSdkVersion 24` | Done |
| App bundle (`.aab`) signed with the upload key | `docs/release.md`, section e) | Builds: 59.7 MB, `CN=Ghareeb` |
| Privacy policy on the web, also linked in the app | `https://denver6-d.github.io/ghareeb-showcase/privacy/` (Arabic: `/ar/privacy/`) | Done, after the public copy is pushed |
| Terms of use, accepted before the first chat | `/terms/`, and the consent box on the Welcome screen | Done |
| In-app account deletion | Account tab → "Delete my account" | Done |
| Web page for deleting an account | `/delete-account/` (Arabic: `/ar/delete-account/`) | Done, after the public copy is pushed |
| Child safety standards on the web | `/child-safety/` (Arabic: `/ar/child-safety/`) | Done, after the public copy is pushed |
| Report and block in every chat | The chat's "Report or block" menu | Done |
| Moderation of every message | Word list, personal-information rules, OpenAI Moderation API | Done |
| App icon 512 × 512, 32-bit PNG | `store/play-icon-512.png` (251 KB) | Done |
| Feature graphic 1024 × 500 | `store/play-feature-graphic-1024x500.png` | Draft: the icon artwork on black, no text. Replace it if you want words on it |
| Phone screenshots | `docs/screenshots/home.png`, `chat.png`, `history.png`, `account.png` (1080 × 2400, 24-bit PNG) | Usable: 4 of the 2 to 8 allowed. They show version 1.0.1 in Arabic, drawn from the app's own widgets (see section 7) |

All the web addresses above start with `https://denver6-d.github.io/ghareeb-showcase`.

## 2. Decisions only you can make

Read these first. Each one is a legal or personal choice that this file cannot make for you.

1. **Your name becomes public.** A personal developer account shows your **legal name**, your
   **country** and your **developer email address** on the store page of the app (verified). The
   full address and phone number are shown only if you earn money on Play or declare yourself a
   trader. Use an email address made for this (`ghareebapp6@gmail.com` works). If you do not want
   your legal name next to an anonymous chat app, do not publish on Google Play.
2. **Trader status** (new, required from November 2026, deadline 1 February 2027). You must
   declare whether you are a "trader" under EU and UK consumer law. Google's guidance says a
   personal hobby or other non-commercial activity is unlikely to be a trader. Ghareeb is free,
   has no ads and no purchases. A wrong "non-trader" declaration can get the app removed
   everywhere, so read Google's page and decide yourself.
3. **Child safety self-certifications.** For an anonymous or random chat app Google makes you
   certify, in Play Console, that the app takes appropriate action on child sexual abuse material
   after learning of it, and that it complies with child safety laws, "including … having a
   process in place to report confirmed CSAM to the National Center for Missing and Exploited
   Children or your relevant regional authority". The app is text only, so images cannot pass
   through it, but the certification is yours: decide which authority you would report to, and
   write that process down before you tick the box. If you want it on the public page too, add
   a sentence to `docs/child-safety.md` and `docs/ar/child-safety.md` (nothing there promises it
   today, because nobody but you can promise it).
4. **A named contact person for child safety.** Google asks for "a name and contact information
   for an individual" who can speak about the app's review procedures. That is you.
5. **People who installed the APK from GitHub.** See "Signing" in section 4.
6. **Who the 12 testers are.** See section 8.

## 3. The developer account

All verified.

1. Go to Play Console and sign up with the Google account you want to own the app. Choose a
   **personal** account. (An organisation account needs a D-U-N-S number. Google requires an
   organisation account only for financial, health, VPN and government apps.)
2. Pay the **US$25 one-time registration fee**. You must be 18 or older. Google may ask for a
   credit card and a government ID, both in your legal name.
3. **Verify your identity:** an official government identity document. Give your legal name and
   legal address exactly as on the document.
4. **Verify a device:** new personal accounts must prove they have a real Android phone, with the
   Play Console mobile app. Any non-rooted phone with Android 10 or newer works.
5. Verify the contact email address and phone number (a code is sent to each). These two are not
   shown to users.
6. Choose the **developer name** shown on Google Play. It can be "Ghareeb".
7. Declare your **trader status** (decision 2 above): Manage account → Account details → About
   you.

You cannot submit an app before the account is verified.

## 4. Create the app, and signing

1. Play Console → Create app. Name: see section 7. Default language: Arabic (ar) or English;
   add the other one as a translation. Type: App. Free.
2. Accept the Developer Program Policies, the US export laws declaration and the Play App Signing
   terms.

**Signing** (verified unless marked):

- Google Play takes an **app bundle** from new apps, not an APK, and **Play App Signing is
  required**: Google holds the key that signs what users install. Your keystore becomes the
  **upload key**. It meets the rules: RSA 4096 (2048 or more is required) and valid well past 22
  October 2033.
- By default Google **creates a new app signing key**. An app installed from Google Play is then
  signed with a different key from the APKs on GitHub (`CN=Ghareeb`), and Android refuses to
  install one over the other. Someone who has the GitHub APK would have to uninstall it first,
  which deletes their chat history and their account token.
- Not verified today: Play Console has offered, when the first release is created, a choice to
  use your own existing key as the app signing key instead ("Export and upload a key from Java
  keystore"). With it, the Play version and the GitHub APKs carry the same signature and update
  each other. It means giving Google a copy of the private key. Look for this choice on the "App
  signing" step of the first release; it cannot be changed afterwards.
- Either way: keep the keystore and its password backed up, as `docs/release.md` says.

## 5. App content declarations

Play Console → Policy and programs → App content. Every item must be filled in, also the ones
that do not apply. The answers:

| Declaration | Answer |
|---|---|
| **Privacy policy** | `https://denver6-d.github.io/ghareeb-showcase/privacy/` |
| **Ads** | No, the app contains no ads |
| **App access** (sign-in details) | No login. Give the reviewer the instructions below |
| **Target audience and content** | **18 and over** only, and tick **Restrict Minor Access** (required for this kind of app) |
| **Content rating** | Fill in the questionnaire: see below |
| **Data safety** | Section 6 |
| **Government apps** | No |
| **Financial features** | None |
| **Health apps** | No health features (see the note below) |
| **News apps** | No |
| **Advertising ID** | No. The app does not use it: the built APK asks for one permission, `INTERNET`, and has no `AD_ID` permission |
| **Child safety standards** | Standards URL: `https://denver6-d.github.io/ghareeb-showcase/child-safety/`. In-app mechanism: yes. The two self-certifications and the contact person: decisions 3 and 4 |

**Why "18 and over" with Restrict Minor Access is not optional** (verified). Since 26 August 2026
Google requires apps "whose core functionality is to facilitate randomly connecting users to
spontaneously communicate with people they do not know" and apps "whose core functionality is for
users to communicate anonymously" to use Play Console's tools to block minors. Ghareeb is both.
With the box ticked, people Google believes to be under 18 cannot find or install the app. The
same two descriptions put the app under the Child Safety Standards policy, whatever category it
is listed in, and "the presence or absence of child users in your app is irrelevant" to that.

**App access: instructions for the reviewer.** Suggested text (English):

> No account, login or payment is needed. Open the app, tick the consent box, tap Start, choose
> any option on the next screen, then "Enter Ghareeb". The Home screen shows four chat types.
> A chat needs a second person who is waiting at the same moment, so a single test device will
> stay on "Looking for…": use two devices and choose "Bored" on both to be matched at once. In a
> chat, the three-dot button opens "Report or block". The Account tab holds "Delete my account".
> The server sleeps when idle: the first connection can take up to a minute.

If the reviewer cannot be expected to use two devices, keep the test partner connected to the
live server during the review (`npm run partner -- --url https://ghareeb.example.com`,
see `docs/server.md`) and say so in the instructions.

**Content rating questionnaire.** Not verified: its exact questions are only visible inside Play
Console. Answer from these facts, and answer accurately, because a wrong answer can remove the
app:

- Category: the one for communication or social apps, not a game.
- Users can communicate with each other: **yes**, one-to-one text chat with strangers.
- Users can exchange content: **text only**. No images, video, voice, files or links.
- The chat is **moderated**: every message is filtered automatically, and users can report and
  block.
- The app does **not** share a user's location, and no user can see another's identity.
- No purchases, no gambling, no ads.
- The app itself contains no violence, sexual content, drugs or bad language. What users write is
  user-generated content.

Expect a mature rating and a "Users interact" notice. That is consistent with 18+.

**Health apps note.** Ghareeb is not a health app and makes no health claim. It does show a help
screen to a user whose message suggests self-harm. Keep the store text free of any claim that the
app treats, helps or improves mental health, or the declaration "no health features" stops being
true.

## 6. Data safety form

Derived from the privacy policy and checked against the code. Google's definitions (verified):
"collect" means sending data off the phone; "share" means passing it to a third party, which does
not include a service provider working on your behalf, or another user when the user asked for
it. Data that only passes through the server's memory is "processed ephemerally": it is still
entered in the form, with that box ticked. A pseudonymous identifier must be declared.

**Three questions at the top**

| Question | Answer | Why |
|---|---|---|
| Does the app collect or share any of the required user data types? | Yes | See the table below |
| Is all of the user data collected by the app encrypted in transit? | Yes | Release builds use HTTPS and WSS only (`usesCleartextTraffic="false"`, and the build stops without an `https://` server address) |
| Do you provide a way for users to request that their data is deleted? | Yes | In the app, and at the web address below |

**Data deletion questions:** the app lets users create an account: yes (it is created
automatically). Account deletion URL:
`https://denver6-d.github.io/ghareeb-showcase/delete-account/`.

**Data types to declare**

| Category → type | Collected | Shared | Ephemeral | Required | Purposes | What it is in Ghareeb |
|---|---|---|---|---|---|---|
| Personal info → **User IDs** | Yes | No | No | Required | App functionality; Account management; Fraud prevention, security and compliance | The random account id the server creates. Stored until the account is deleted, or 12 months after the last sign-in |
| Messages → **Other in-app messages** | Yes | No | No | Required | App functionality; Fraud prevention, security and compliance | Chat messages. Passed on and not stored, except the messages of a reported chat, kept 90 days. Checked by the OpenAI Moderation API, a service provider |
| Personal info → **Other info** | Yes | No | Yes | Optional | App functionality | The gender badge, if the user chose one. Held in memory for the queue and the chat, never stored |
| App activity → **App interactions** | Yes | No | No | Required | App functionality; Fraud prevention, security and compliance | The day of the last sign-in, and the type of chat joined (in the server log, next to the account id) |
| App activity → **Other actions** | Yes | No | No | Required | App functionality; Fraud prevention, security and compliance | Thanks received (a count), blocks, and reports |

**Data types that are not collected** (answer No):

- **Location** (approximate and precise). The IP address is used only as a counter key for the
  limit on new accounts, in memory, and never to work out where someone is.
- **Device or other IDs.** No device id, no advertising id, no installation id.
- **Name, email address, phone number, address, contacts, photos, videos, audio, files, calendar,
  financial info, health and fitness, web browsing, installed apps, search history.** The app asks
  for none and has no permission to read any.
- **App info and performance** (crash logs, diagnostics). The app sends none.

**Two judgements in the table above, so you can change them:**

- Messages are marked "not shared" because OpenAI processes them only to return moderation
  scores, on the server's behalf. If you would rather not rely on the service-provider rule,
  mark them shared for "Fraud prevention, security and compliance".
- "App interactions" and "Other actions" are declared to be on the safe side. They describe
  small things (a date, a count, blocks, reports), but they are stored with the account id.

Chat history is **not** declared: it stays on the phone, and data that never leaves the phone is
not "collected".

## 7. Store listing

Limits (verified): app name 30 characters, short description 80, full description 4,000.

**Category.** Communication fits best. (Social would also do; the child safety rules apply either
way.) **Contact email:** `ghareebapp6@gmail.com`. **Website:**
`https://denver6-d.github.io/ghareeb-showcase/`.

**Do not** put prices, rankings, "best", "#1", or health claims in the name, icon or texts.

### Arabic

App name (19 characters):

```text
غريب: محادثة مجهولة
```

Short description (70 characters):

```text
تحدّث مع غريب واحد في كل مرة. بلا أسماء ولا ملفات شخصية. للبالغين فقط.
```

Full description (1,255 characters):

```text
غريب تطبيق محادثة نصية بين شخصين بالغين لا يعرف أحدهما الآخر. بلا أسماء، بلا صور، بلا ملفات شخصية، بلا قوائم أصدقاء.

كيف يعمل
• تختار نوع المحادثة: فضفضة، رأي، نصيحة، أو ملل.
• تختار دورك: هل تريد أن تتكلم، أم أن تستمع وتساعد؟
• يجمعك التطبيق بشخص واحد في الدور المقابل، وتبدأ المحادثة فورًا.
• يستطيع كل منكما إنهاء المحادثة في أي لحظة.

خصوصيتك
• لا نطلب اسمًا ولا بريدًا إلكترونيًا ولا رقم هاتف. حسابك معرّف عشوائي.
• محادثاتك محفوظة على هاتفك فقط، وهي مشفّرة، ويمكنك حذفها متى شئت.
• الخادم يمرّر الرسائل ولا يحفظها. الاستثناء الوحيد: إذا بُلّغ عن محادثة، تُحفظ رسائلها 90 يومًا لمراجعة البلاغ.
• بلا إعلانات، وبلا أدوات تتبّع.
• يمكنك حذف حسابك من داخل التطبيق في أي وقت.

الأمان
• للبالغين فقط: 18 سنة فأكثر.
• نص فقط: لا صور ولا روابط.
• تُفحص كل رسالة آليًا قبل تسليمها، وتُرفض الرسائل التي فيها أرقام هواتف أو حسابات تواصل.
• في كل محادثة زر للإبلاغ وزر للحظر. من تحظره لن تجمعك به محادثة مرة أخرى.
• الحسابات التي تخالف القواعد تُوقف.

مهم
من تلقاهم في غريب غرباء، وليسوا مختصين. غريب ليس خدمة طبية ولا نفسية ولا خدمة طوارئ. إذا كنت في خطر، فاتصل برقم الطوارئ في بلدك.

التطبيق بالعربية والإنجليزية.

سياسة الخصوصية: https://denver6-d.github.io/ghareeb-showcase/ar/privacy/
شروط الاستخدام: https://denver6-d.github.io/ghareeb-showcase/ar/terms/
```

### English

App name (23 characters):

```text
Ghareeb: Anonymous Chat
```

Short description (73 characters):

```text
Talk to one stranger at a time. No names, no profiles. Adults only (18+).
```

Full description (1,597 characters):

```text
Ghareeb ("stranger" in Arabic) is a text chat between two adults who do not know each other. No names, no photos, no profiles, no friend lists.

How it works
• Choose a type of chat: venting, opinion, advice, or just a casual chat.
• Choose your role: do you want to talk, or to listen and help?
• The app pairs you with one person in the matching role, and the chat starts at once.
• Either of you can end the chat at any moment.

Your privacy
• No name, email address or phone number is asked for. Your account is a random ID.
• Your chats are saved only on your phone, encrypted, and you can delete them whenever you like.
• The server passes messages on and does not store them. The one exception: if a chat is reported, its messages are kept for 90 days so the report can be reviewed.
• No ads and no trackers.
• You can delete your account in the app at any time.

Safety
• Adults only: 18 and over.
• Text only: no images and no links.
• Every message is checked automatically before it is delivered, and messages with phone numbers or social media accounts are refused.
• Every chat has a report button and a block button. You are never matched again with someone you blocked.
• Accounts that break the rules are suspended.

Important
The people you meet in Ghareeb are strangers, not professionals. Ghareeb is not a medical, psychological or emergency service. If you are in danger, call your local emergency number.

The app is in Arabic and English.

Privacy policy: https://denver6-d.github.io/ghareeb-showcase/privacy/
Terms of use: https://denver6-d.github.io/ghareeb-showcase/terms/
```

### Graphics

| Asset | Rule (verified) | File |
|---|---|---|
| App icon | 512 × 512, 32-bit PNG, at most 1024 KB | `store/play-icon-512.png` |
| Feature graphic | 1024 × 500, JPEG or 24-bit PNG without alpha. Required | `store/play-feature-graphic-1024x500.png` (draft) |
| Phone screenshots | 2 to 8, PNG or JPEG without alpha, each side 320 to 3840 px, the long side at most 2.3 times the short side | `docs/screenshots/*.png`: 1080 × 2400 (2.22 times as long as wide), no alpha channel |

The four screenshots show version 1.0.1, in Arabic: Home with its three tabs, a chat (with made-up
text, never a real conversation), the Chats tab and the Account tab. They are drawn from the app's
own widgets by one command, described in `docs/screenshots/README.md`: run it again whenever a
screen changes, so the pictures match the version you upload. Not made yet: the Welcome screen
with the consent, and a second set in English for the English listing, if you want them.
Screenshots must not suggest that the app is for children.

## 8. The closed test: 12 testers for 14 days

Verified. A personal account created after 13 November 2023 cannot publish to production, or
even open an open test, until:

- a **closed test** has run with **at least 12 testers** opted in,
- **continuously for the 14 days** before you apply.

Steps:

1. Finish section 5 and section 6 first: a closed test already needs the Data safety form, the
   privacy policy and the content rating.
2. Build the bundle (`docs/release.md`, section e) and upload it: Testing → Closed testing →
   Create track → Create release.
3. Add the testers: an email list of at least 12 Google accounts (add a few more, in case some
   drop out), or a Google Group.
4. Send them the opt-in link from the track's page. Each tester must open the link, accept, and
   install the app from Google Play. A tester who leaves and comes back restarts their 14 days.
5. Choose adults: the app is for people aged 18 or older, and with Restrict Minor Access on, an
   account Google believes to be a minor's cannot install it.
6. Ask them to really use it: a chat needs two people online at once, so agree on times. Collect
   what they report.
7. After 14 days with 12 or more testers still opted in: Dashboard → **Apply for production**.
   The form asks about the closed test, about the app, and about its readiness for production.
   Answer from what the testers actually did and told you.

An internal test track (a short list of testers you name; not verified today: up to 100) is
useful before this, to check that the bundle installs and connects. It does not count towards
the 12 and 14.

## 9. User-generated content: what the policy asks, and how Ghareeb meets it

The policy's own list (verified), item by item.

| The policy requires that the app… | In Ghareeb |
|---|---|
| "Requires users accept the app's terms of use and/or user policy before users can create or upload UGC" | The Welcome screen: nothing else in the app opens until the user ticks "I'm 18 or older, and I agree to the chat rules, the Terms of Use and the Privacy Policy". Both names are links to the pages |
| "Defines objectionable content and behaviors … and prohibits them in the app's terms of use or user policies" | `/terms/`, section 4 "What is not allowed", and `/child-safety/` |
| "Conducts UGC moderation, as is reasonable and consistent with the type of UGC hosted by the app" | Every message is checked before delivery: word lists (standard Arabic, Arabic dialects, and Arabic written in Latin letters), rules that refuse phone numbers, email addresses, social media accounts and links, then the OpenAI Moderation API. Text only: no images, video, voice or files |
| "providing an in-app system for reporting … objectionable UGC and users" | "Report this chat" in every chat and for 10 minutes after it ends, with a reason. The report carries the chat's messages, which the server verifies as genuine |
| "…and blocking objectionable UGC and users" (required for one-to-one features) | "Block this person" in every chat and for 10 minutes after. A report also blocks. A blocked pair is never matched again, and the other person is not told |
| "taking action against UGC or users where appropriate" | Messages that fail a check are not delivered. An account is suspended automatically after 3 different reporters within 24 hours whose reports hold a genuine message from it, or after one such report that the person seems under 18; the developer reads every report and can suspend from it (`npm run admin`) |
| "Provides safeguards to prevent in-app monetization from encouraging objectionable user behavior" | There is no monetisation of any kind |
| Account deletion, in the app | Account tab → "Delete my account", also on the screen of a suspended account. `delete_account` in `docs/protocol.md` |
| Account deletion, on the web | `/delete-account/`: by email with the account id, which the app shows. An account not used for 12 months is deleted automatically |
| Retained data explained to users | Reports are kept after an account is deleted: stated in the app's confirmation, in `/privacy/` and on `/delete-account/` |

Things the policy warns about that are not solved by code:

- "Apps that continually fail to address user complaints about objectionable content" are a
  violation. Read the reports regularly (`npm run admin -- reports`), and answer the email
  address.
- An app that becomes known as a place where objectionable content thrives is removed. Sexual
  content is not allowed in Ghareeb at all; being 18+ does not change that.
- Ghareeb's own age check is a checkbox, not a neutral age screen. The rule that allows
  "incidental" sexual content behind an age screen is therefore **not** something to rely on.

## 10. The release itself

1. Raise the build number in `app/pubspec.yaml` (the number after `+`). Google Play refuses a
   version code it has already seen.
2. Build and check the bundle: `docs/release.md`, section e).
3. Upload it to the closed test track first (section 8), later to production.
4. Release notes, in each language of the listing: say what changed in plain words.
5. Choose the countries. Restrict Minor Access relies on Google's own age signals.
6. Send the release for review. A review of an app for adults can take 7 days or longer.

## 11. After the app is public

- Keep the four policy pages true to the code. `server/src/policy-pages.test.ts` fails when a
  number, a table or a button name stops matching.
- Change the Data safety form whenever the server starts storing something new.
- Each year Google raises the required target API level (the last change took effect on 31
  August 2026). Updating Flutter usually brings it.
- From February 2027 Google announces new technical quality thresholds, and from April 2027 a
  "restore credentials" requirement. Not read in detail: check Play Console's inbox.
- Google also lists "Android developer verification" (register your Play apps in Play Console).
  For an app created in Play Console this should already be the case: check the Console's home
  page.

## 12. Not verified

- The wording of the content rating questionnaire, and the rating that results.
- The choice to use your own key for Play App Signing (section 4).
- The exact text of the Advertising ID and News declarations.
- Country-specific rules (South Korea, for example, asks personal accounts for a phone number).
- Google's help pages show no "last updated" date, so only the policy's effective date (29
  October 2026) and the dates on developer.android.com are known.

## Sources

All read on 30 November 2026.

| Topic | Page |
|---|---|
| Target API level | https://developer.android.com/google/play/requirements/target-sdk ("Starting August 31 2026: New apps and app updates must target Android 16 (API level 36) or higher"), and https://support.google.com/googleplay/android-developer/answer/11926878 |
| App bundles | https://developer.android.com/guide/app-bundle |
| Bundle size limits | https://support.google.com/googleplay/android-developer/answer/9859372 |
| Play App Signing | https://support.google.com/googleplay/android-developer/answer/9842756 and https://developer.android.com/studio/publish/app-signing |
| Registration fee | https://support.google.com/googleplay/android-developer/answer/6112435 |
| Identity verification | https://support.google.com/googleplay/android-developer/answer/10841920 |
| What a personal account shows publicly | https://support.google.com/googleplay/android-developer/answer/13628312 |
| Device verification | https://support.google.com/googleplay/android-developer/answer/14316361 |
| Trader status | https://support.google.com/googleplay/android-developer/answer/17594752 |
| Closed test, 12 testers, 14 days | https://support.google.com/googleplay/android-developer/answer/14151465 |
| User-generated content policy | https://support.google.com/googleplay/android-developer/answer/9876937 |
| Account deletion | https://support.google.com/googleplay/android-developer/answer/13327111 and https://support.google.com/googleplay/android-developer/answer/10144311 |
| Child Safety Standards | https://support.google.com/googleplay/android-developer/answer/14747720 and https://support.google.com/googleplay/android-developer/answer/9878809 |
| Age-restricted content, Restrict Minor Access | https://support.google.com/googleplay/android-developer/answer/16302250 and https://support.google.com/googleplay/android-developer/answer/9867159 |
| Data safety form | https://support.google.com/googleplay/android-developer/answer/10787469 |
| Content ratings | https://support.google.com/googleplay/android-developer/answer/9898843 |
| App content declarations | https://support.google.com/googleplay/android-developer/answer/9859455 |
| Store listing and graphics | https://support.google.com/googleplay/android-developer/answer/9866151 and https://support.google.com/googleplay/android-developer/answer/9859152 |
| Policy deadlines | https://support.google.com/googleplay/android-developer/table/12921780 |
