# Screenshots

The root `README.md` and the website show the screenshots in this folder. They are not taken on a
phone: a script draws them from the real app widgets, so they can be made again after any change
to a screen.

| File | Screen |
|---|---|
| `home.png` | Home: the four conversation types |
| `chat.png` | A venting chat in progress (made-up text, never a real conversation) |
| `history.png` | Chats: the list of saved chats |
| `account.png` | Account: the account id (all zeros) and "Delete my account" |

All four are in Arabic (it shows the right-to-left layout), 1080 × 2400 pixels, 24-bit PNG without
an alpha channel, which is what Google Play accepts for phone screenshots.

## Making them again

One command, in `app\`:

```powershell
cd app
& $flutter test test/screenshots/generate_screenshots.dart
```

(`$flutter` is the full path of `flutter.bat`, see `docs/release.md`. With Flutter on the `PATH`:
`flutter test test/screenshots/generate_screenshots.dart`.)

It takes about 20 seconds and overwrites the four files. Then look at them, and commit them.

## How it works

`app/test/screenshots/generate_screenshots.dart` starts the whole app four times inside
`flutter test`, with the same fakes the widget tests use: a fake server connection, an in-memory
history database, a fixed clock. It loads the app's own font (IBM Plex Sans Arabic, from
`app/assets/fonts/`), brings the app to each screen by tapping and typing like a user, and writes
the screen as a PNG. There is no network, no emulator and no phone.

- **Same input, same bytes.** Running it twice on the same computer and Flutter version writes
  identical files, so `git status` shows a change only when a screen really changed. Another
  Flutter version may draw text a little differently.
- **It is not part of `flutter test`.** The normal run only loads files whose name ends in
  `_test.dart`. This file's name does not, on purpose, because it writes into `docs/`. Do not
  rename it.
- **The phone:** 1080 × 2400 pixels at 2.625 pixels per point (about 411 × 914 points), with room
  for the status bar at the top. The status bar itself belongs to Android, so it is not drawn.
- **The texts** (the chat, the three saved chats, the account id) are at the top of the script.
  They are invented. Never paste a real conversation there.
- **What is left out on purpose:** the "online now" number on Home. The server sends it only when
  enough people are online, and a made-up number in a public picture would be a claim.

To add a screen, add one `_screenshot('name', ...)` block to the script and a row to the table
above.
