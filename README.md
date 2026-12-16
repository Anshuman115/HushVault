# HushVault

HushVault is a local-only private photo and video vault for Android 14 and later. Media is kept in app-private storage behind the app lock, and nothing leaves the phone.

## What works now

- Create a vault with a password; the recovery key is shown once at the end. On a new phone, open an existing vault from a connected Google Drive account with the password or the recovery key.
- Unlock with a recovery key, or with Android biometrics when the device and Keystore support it.
- Auto-lock after a configurable timeout, and whenever the app leaves the foreground.
- Import photos and videos from the Android document picker.
- Store each import as a plain file in app-private storage with a thumbnail. Import keeps a copy; the original stays in the phone's gallery.
- Skip duplicate content (matched by SHA-256).
- Browse the vault, sort the gallery by date taken, name, size, duration or a custom order, open photos, play and seek video straight from the stored file, and delete items.
- Settings for the lock timeout and the biometrics toggle.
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
npm run scan:secrets
npm run scan:em-dash
```

## Important limits

Media files are not encrypted by HushVault: they are plain files in app-private storage that only HushVault can read on a normal device, and the app lock controls access inside the app. A rooted or compromised device can read them. Secure deletion of flash storage cannot be guaranteed. Password loss means data loss unless you saved the recovery key. See `docs/SECURITY.md` for the detail and `docs/INDEX.md` for the other docs.
