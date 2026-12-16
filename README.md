# HushVault

HushVault is a local-only private photo and video vault for Android 14 and later. Media is kept in app-private storage behind the app lock, and nothing leaves the phone.

## What works now

- Create a vault with a password, and lock or unlock it with that password.
- Unlock with a recovery key, or with Android biometrics when the device and Keystore support it.
- Auto-lock after a configurable timeout, and whenever the app leaves the foreground.
- Import photos and videos from the Android document picker.
- Store each import as a plain file in app-private storage with a thumbnail, and keep files out of the Gallery app with `.nomedia`.
- Skip duplicate content (matched by SHA-256).
- Browse the vault, sort the gallery by date taken, name, size, duration or a custom order, open photos, play and seek video straight from the stored file, and delete items.
- Settings for the lock timeout, the biometrics toggle, and the recovery key.
- Sign release builds with a dedicated, gitignored release keystore.

## Run

```bash
npm install
npm start
npm run android
```

The Android build needs Java, the Android SDK, Gradle wrapper access, and a connected device or emulator.

## Quality checks

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run guide:smoke
npx playwright install chromium
npm run guide:browser
npm run scan:secrets
npm run scan:em-dash
```

## Important limits

A compromised or rooted device can defeat local protections. Secure deletion of flash storage cannot be guaranteed. Password loss means data loss unless you saved the recovery key. Media files are not encrypted: they are plain files in app-private storage that only HushVault can read on a normal device, and the app lock controls access inside the app. Only the vault key (wrapped by your password) and the recovery key are encrypted. Playback uses the stored file directly, with no temporary copy. See `docs/SECURITY.md` for the detail.

Read the documentation index at `docs/INDEX.md` or open `docs/guide.html` for the guided overview.
