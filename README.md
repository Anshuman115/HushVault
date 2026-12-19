# HushVault

HushVault is a private photo, video and PDF vault for Android 14 and later. Media is kept in app-private storage on the phone behind the app lock. Items you upload go to Google Drive accounts that you connect, as encrypted copies. There is no HushVault backend and no HushVault account.

## What works now

- Create a vault with a password; the recovery key is shown once at the end. On a new phone, open an existing vault from a Google Drive account or a Cloudflare R2 bucket with the password or the recovery key.
- Unlock with a recovery key, or with Android biometrics when the device and Keystore support it.
- Auto-lock after a configurable timeout, and whenever the app leaves the foreground unless you turn that off in Settings. The lock screen covers the app, so unlocking returns to where you were.
- Import photos, videos and PDFs from the Android document picker, or receive them from other apps through Android's Share menu (imported into All items once the vault is unlocked).
- Store each import as a plain file in app-private storage with a thumbnail, and skip duplicate content (matched by SHA-256). After a picker import you can delete the originals that are in the vault from the phone, through one Android confirmation.
- Browse the vault from a folders grid with All items and Favourites first. Folders are albums: an item can be in several, and the folders are restored from the cloud catalog on a new phone. Arrange the folders and pick their covers; create, rename and delete folders.
- Search folders and items by name.
- In All items and in each folder, filter by type and by state, sort by date taken (the date in the photo or video, else in its file name, else the file's modified time, else the import time), name, size, duration or a custom order (each remembered per folder), and change the grid size by pinching.
- Select by long press and drag, then add to a folder, Move to folder (with Undo), upload, remove, delete or export. In the custom order a long press and drag moves a thumbnail to a new place instead.
- Open photos, scroll through PDF pages with pinch and double-tap zoom, and play and seek video straight from the stored file; favourite or rename an item, rotate a photo, mute videos.
- Export items to Pictures/HushVault, Movies/HushVault and Documents/HushVault on the phone.
- Connect Google Drive accounts and Cloudflare R2 buckets as storage spaces; an R2 space has a size limit, 10 GB by default, that you can change. Each item is uploaded to one space that has room for it, chosen automatically by most free space or by you per upload. Upload runs as a background job with a notification and can be cancelled and resumed.
- Items show their state: Phone only, Phone and cloud, or Cloud only.
- Download a Cloud only item again by tapping it.
- Remove an item from the phone (it stays in the cloud as Cloud only), remove it from the cloud (it stays on the phone), or delete it from both.
- Settings for the lock timeout, locking when leaving the app, the biometrics toggle, the storage spaces and a storage summary, and Change password.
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

Media files on the phone are not encrypted by HushVault: they are plain files in app-private storage that only HushVault can read on a normal device, and the app lock controls access inside the app. A rooted or compromised device can read them. Cloud copies are encrypted before they leave the phone. A storage provider can still see that the account holds a HushVault vault, the vault id, random file names, the sizes and times of the encrypted files, and `vault.json`, which holds the vault key wrapped by your password and by the recovery key. Names, types and sizes of your media stay inside the encrypted catalog and files. Delete and Remove from cloud delete the encrypted copy from the account; copies Google keeps on its side and flash storage on the phone cannot be guaranteed to be unrecoverable. Password loss means data loss unless you saved the recovery key. See `docs/SECURITY.md` for the detail and `docs/INDEX.md` for the other docs.
