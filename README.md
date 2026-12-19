# HushVault

A private photo, video and PDF vault for Android. It keeps your items on the phone and stores encrypted copies in the Google Drive accounts and Cloudflare R2 buckets you connect. There is no HushVault account and no HushVault server. It is free.

<p align="center">
  <img src="docs/screenshots/gallery.png" width="220" alt="Gallery with Phone only and Phone and cloud marks">
  <img src="docs/screenshots/selection.png" width="220" alt="Selecting items to remove from the phone or the cloud">
  <img src="docs/screenshots/storage-spaces.png" width="220" alt="Storage spaces with a Cloudflare R2 bucket">
  <img src="docs/screenshots/viewer.png" width="220" alt="Photo viewer">
</p>

## Install

1. Download the APK from the [latest release](../../releases/latest).
2. Android asks you to allow installing unknown apps for your browser or file manager. Allow it, then open the APK.

HushVault needs Android 14 or later (API 34).

Installing a newer APK over the old one keeps your vault. Uninstalling the app deletes everything that exists only on the phone.

## How storage works

1. Items you import live on the phone in app-private storage.
2. Upload sends an encrypted copy to one connected storage space. HushVault picks the space with the most free room, or you pick one.
3. After upload you can remove the phone copy. The item becomes Cloud only, and tapping it downloads it again.
4. On a new phone, open your vault from any connected space with the password or the recovery key.

Each item shows its state: Phone only, Phone and cloud, or Cloud only.

## Connect Google Drive

Go to Settings > Storage spaces, choose Google Drive and sign in. HushVault asks for the `drive.file` permission, so it can only see files it created. You can add several Google accounts.

## Connect Cloudflare R2

R2 is Cloudflare's object storage. Its free tier includes 10 GB of storage. Cloudflare asks for a payment card before it turns R2 on, even on the free tier.

1. Create a Cloudflare account and open R2 in the dashboard.
2. Create a bucket.
3. Create an R2 API token with Object Read & Write, limited to that bucket.
4. Copy the Account ID, the Access Key ID and the Secret Access Key.
5. In HushVault go to Settings > Storage spaces > Cloudflare R2. Enter the Account ID, Access Key ID, Secret Access Key and Bucket name.
6. Set the size limit in GB. The default is 10. HushVault stops uploading to the bucket at this limit, so keep it at or below your plan.

See [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) for current limits.

## Features

- Create a vault with a password and a recovery key. Unlock with the password, the recovery key or biometrics.
- Auto-lock after a timeout and when the app leaves the foreground.
- Import photos, videos and PDFs from the document picker or the Android Share menu. Duplicates are skipped.
- Folders work like albums: an item can be in several. Arrange folders and pick their covers.
- Search by name. Filter by type and state, sort by date, name, size, duration or custom order, and pinch to change the grid size.
- Select by long press and drag, then add to a folder, upload, remove, delete or export.
- View photos with zoom, scroll PDFs, and play video straight from the stored file.
- Export items to Pictures, Movies and Documents on the phone.
- Upload runs as a background job with a notification. You can cancel and resume it.
- Remove an item from the phone, from the cloud, or from both.
- Settings for the lock timeout, biometrics, storage spaces, a storage summary and Change password.

## Security and privacy

- Cloud copies, thumbnails and the catalog are encrypted on the phone before upload with AES-256-GCM.
- The vault key is wrapped by a key derived from your password (scrypt) and again by the recovery key. The password is never stored. If you lose both, the data is gone.
- A storage provider can still see that the account holds a HushVault vault, random file names, the sizes and times of the encrypted files, and `vault.json`. Names, types and sizes of your media stay inside the encrypted data.
- Files on the phone are not encrypted by HushVault. They are plain files in app-private storage, and the app lock controls access inside the app. A rooted or compromised device can read them.

Details are in [docs/SECURITY.md](docs/SECURITY.md).

## Build from source

You need Node 20 or later, a JDK and the Android SDK.

```bash
npm install
npm start
npm run android
```

Run `npm run android` with a device or emulator connected. Checks:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run scan:secrets
npm run scan:em-dash
```

A release build needs your own keystore: `android/app/keystore.properties` and `android/app/release.keystore`. Both are gitignored.

Google sign-in uses Google Play services authorization with the `drive.file` scope. In your own build it only works if you create a Google Cloud OAuth client of type Android for your package name and signing key, and enable the Google Drive API.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Testing](docs/TESTING.md)

## Licence

See [LICENSE](LICENSE).
