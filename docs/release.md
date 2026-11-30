# Release APK and app bundle

How to build a signed release APK of the app that talks to the live server
`https://ghareeb.example.com`, and install it on a phone. Section e) builds the app bundle
(`.aab`) that Google Play takes instead of an APK; the checklist for publishing there is
`docs/play-store.md`. Every command is for
**PowerShell**, run from the repository root (`ghareeb\`) unless it says otherwise.

> **Back up the keystore — and its password — before anything else.** Android installs an update
> only if it is signed with the **same key** as the installed app. If the keystore file or its
> password is lost, no update can ever be installed over the app: every user would have to
> uninstall it, which deletes their account and their whole chat history (it lives only on the
> phone). Keep the `.jks` file and the password in at least two places, e.g. a password manager
> and an offline copy (USB stick). Never commit either, never put them in the repository folder.

## What the build checks for you

- **Signing:** a release build is signed with the upload key from `app\android\key.properties`.
  If that file is missing, incomplete, or its `storeFile` points nowhere, the build stops with a
  message. It never falls back to the debug key.
- **Server address:** a release build stops unless `SERVER_URL` is given and starts with
  `https://`. The app itself checks this again at start-up and refuses to run without it (the
  error is in `adb logcat`).
- **Network:** release allows HTTPS/WSS only. Cleartext `http://`/`ws://` is allowed only in debug
  builds (`app\android\app\src\debug\`).

## Tools used

None of these is on `PATH` on this PC, so the commands use full paths:

```powershell
$keytool = "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe"
$flutter = "$env:USERPROFILE\dev\flutter\bin\flutter.bat"
$adb     = "$env:LOCALAPPDATA\Android\sdk\platform-tools\adb.exe"
$apksigner = "$env:LOCALAPPDATA\Android\sdk\build-tools\36.0.0\apksigner.bat"
```

Set these four variables in each new PowerShell window before the steps below.

## a) Create the upload keystore (once, outside the repository)

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\keys" | Out-Null
& $keytool -genkeypair -v `
  -keystore "$env:USERPROFILE\keys\ghareeb-upload.jks" `
  -alias upload `
  -keyalg RSA -keysize 4096 -validity 10000 `
  -dname "CN=Ghareeb"
```

- keytool **asks** for the password (twice). Type it there: never pass it with `-storepass` on
  the command line, where it would stay in the PowerShell history.
- Use at least 6 characters, and avoid `\` in the password (it is an escape character in
  `key.properties`). Letters, digits and `-_.!@` are fine.
- The keystore is PKCS12, which has **one** password for the store and the key: you will use the
  same password for `storePassword` and `keyPassword`.
- `-dname "CN=Ghareeb"`: the certificate is inside every APK and anyone can read it. Don't put
  your name, city or e-mail there.
- `-validity 10000` is about 27 years: the key must outlive the app.

Back it up now (see the warning at the top).

To see the certificate later (asks for the password): `& $keytool -list -v -keystore "$env:USERPROFILE\keys\ghareeb-upload.jks"`.

## b) key.properties

Create `app\android\key.properties` (git-ignored; check with `git check-ignore -v app\android\key.properties`)
with Notepad, so the password never goes through the shell:

```powershell
notepad app\android\key.properties
```

Contents (replace `<you>` and both passwords; keep the **forward slashes**, because a backslash is
an escape character in this file):

```properties
storeFile=C:/Users/<you>/keys/ghareeb-upload.jks
storePassword=<the keystore password>
keyAlias=upload
keyPassword=<the same password>
```

Save it as UTF-8 (Notepad's default). No quotes around the values, no spaces after them.

## c) Build the release APK

In `app\`:

```powershell
cd app
& $flutter build apk --release --dart-define=SERVER_URL=https://ghareeb.example.com
```

The APK is `app\build\app\outputs\flutter-apk\app-release.apk`. Check that it is signed with the
upload key and not the debug key (the SHA-256 must match the one `keytool -list -v` shows):

```powershell
& $apksigner verify --print-certs build\app\outputs\flutter-apk\app-release.apk
```

The first line should read `Signer #1 certificate DN: CN=Ghareeb`. `CN=Android Debug` would mean
the debug key.

## d) Install it on the phone with adb

1. On the phone: **Settings → About phone**, tap **Build number** seven times, then
   **Settings → System → Developer options → USB debugging** on.
2. Connect the phone by USB and accept the "Allow USB debugging?" prompt.
3. In `app\`:

```powershell
& $adb devices          # the phone must be listed as "device", not "unauthorized"
& $adb install -r build\app\outputs\flutter-apk\app-release.apk
```

`-r` replaces an installed copy signed with the **same** key and keeps its data.

If the phone has a **debug** build of Ghareeb on it (from `flutter run`), the install fails with
`INSTALL_FAILED_UPDATE_INCOMPATIBLE`, because the debug build is signed with a different key.
Then uninstall it first. This **deletes the app's data on that phone** (account, chat history):

```powershell
& $adb uninstall io.github.denver6d.ghareeb
& $adb install build\app\outputs\flutter-apk\app-release.apk
```

If the app does not get past the launch screen, read its log:

```powershell
& $adb logcat -s flutter
```

The free Render service sleeps after 15 minutes without requests; the first connection can then
take about a minute.

## e) Build the app bundle for Google Play

Google Play takes an Android App Bundle (`.aab`), not an APK. It is built from the same code,
with the same two checks (the upload key from `key.properties`, and an `https://` `SERVER_URL`):
without either, the build stops with the same message as the APK build.

In `app\`:

```powershell
& $flutter build appbundle --release --dart-define=SERVER_URL=https://ghareeb.example.com
```

The bundle is `app\build\app\outputs\bundle\release\app-release.aab`. To check that it is signed
with the upload key (it prints the certificate, and asks for no password):

```powershell
$jarsigner = "C:\Program Files\Android\Android Studio\jbr\bin\jarsigner.exe"
& $jarsigner -verify -verbose -certs build\app\outputs\bundle\release\app-release.aab | Select-String "CN=|jar verified"
```

It must show `CN=Ghareeb` and `jar verified`.

- **Version code.** A bundle carries the build number from `pubspec.yaml` as it is (`1.0.1+3` is
  version code 3). The split APKs of section c) add 1000 or 2000 for the processor type, so they
  have other numbers. Google Play refuses a version code it has already seen: raise the number
  after `+` in `app\pubspec.yaml` for every upload.
- **A bundle cannot be installed with adb.** To try the app on a phone, use the APK of section c),
  or an internal test track in Play Console.
- **The key.** With Play App Signing, Google keeps the key that signs what users install, and
  the key in `key.properties` becomes the **upload key**: it only proves that an upload comes
  from you. Read "Signing" in `docs/play-store.md` before the first upload: the choice made there
  decides whether people who installed the APK from GitHub can later update from Google Play.
