# HushVault

HushVault is a private photo and video vault for Android 14 and later. Media is kept in app-private storage on the phone behind the app lock. Items you upload go to Google Drive accounts that you connect, as encrypted copies. There is no HushVault backend and no HushVault account.

## What works now

- Create a vault with a password; the recovery key is shown once at the end. On a new phone, open an existing vault from a connected Google Drive account with the password or the recovery key.
- Unlock with a recovery key, or with Android biometrics when the device and Keystore support it.
- Auto-lock after a configurable timeout, and whenever the app leaves the foreground.
- Import photos and videos from the Android document picker.
- Store each import as a plain file in app-private storage with a thumbnail. Import keeps a copy; after a picker import you can delete the originals from the phone, through one Android confirmation.
- Receive photos and videos shared from other apps through Android's Share menu; they are imported into All items once the vault is unlocked.
- Skip duplicate content (matched by SHA-256).
- Browse the vault from a folders grid with All items first. Folders are albums: an item can be in several, and the folders are restored from the cloud catalog on a new phone.
- In All items and in each folder, filter by type and by state, sort by date taken, name, size, duration or a custom order (each remembered per folder), and open photos and play and seek video straight from the stored file.
- Connect Google Drive accounts as storage spaces. Each item is uploaded to one account that has room for it, chosen automatically by most free space or by you per upload. Upload runs as a background job with a notification and can be cancelled and resumed.
- Items show their state: On phone, Uploaded, or Cloud only.
- Download a Cloud only item again by tapping it.
- Remove an item from the phone (it stays in the cloud as Cloud only), remove it from the cloud (it stays on the phone), or delete it from both.
- Settings for the lock timeout, the biometrics toggle and the storage spaces.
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

Media files on the phone are not encrypted by HushVault: they are plain files in app-private storage that only HushVault can read on a normal device, and the app lock controls access inside the app. A rooted or compromised device can read them. Cloud copies are encrypted before they leave the phone. A storage provider can still see that the account holds a HushVault vault, the vault id, random file names, the sizes and times of the encrypted files, and `vault.json`, which holds the vault key wrapped by your password and by the recovery key. Names, types and sizes of your media stay inside the encrypted catalog and files. Delete from both and Remove from cloud delete the encrypted copy from the account; copies Google keeps on its side and flash storage on the phone cannot be guaranteed to be unrecoverable. Password loss means data loss unless you saved the recovery key. See `docs/SECURITY.md` for the detail and `docs/INDEX.md` for the other docs.
