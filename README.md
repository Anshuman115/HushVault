# HushVault

A private photo, video and PDF vault for Android. Items stay on the phone, and encrypted copies go to the Google Drive accounts, Cloudflare R2 buckets and S3-compatible buckets you connect. There is no HushVault account and no HushVault server.

<p align="center">
  <img src="docs/screenshots/home.jpg" width="220" alt="Home with folders">
  <img src="docs/screenshots/gallery.jpg" width="220" alt="Travel folder with Phone only, Phone and cloud, and Cloud only marks">
  <img src="docs/screenshots/viewer.jpg" width="220" alt="Photo viewer">
  <img src="docs/screenshots/storage-spaces.jpg" width="220" alt="Storage spaces with a Cloudflare R2 bucket">
</p>

- Encrypted copies are spread over your own Google Drive accounts, R2 buckets and S3-compatible buckets.
- Cloud only items: remove the phone copy and download it again when you tap the item.
- Open your vault on a new phone with the password or the recovery key.
- Folders work like albums, so an item can be in several.
- Photos, videos and PDFs, imported from the picker or the Android Share menu.
- App lock with a password or fingerprint, plus auto-lock.

## Install

Download the APK from the [latest release](../../releases/latest). Android will ask you to allow installing unknown apps for your browser or file manager; allow it, then open the APK.

HushVault needs Android 14 or later (API 34). Installing a newer APK over the old one keeps your vault. Uninstalling deletes everything that exists only on the phone.

## How storage works

1. Imported items live on the phone in app-private storage.
2. Upload sends an encrypted copy to one connected space. HushVault picks the one with the most free room, or you pick.
3. After upload you can remove the phone copy. The item becomes Cloud only.
4. On a new phone, open your vault from any connected space.

Each item shows one of three states: Phone only, Phone and cloud, or Cloud only.

## Connect Google Drive

Go to Settings > Storage spaces, choose Google Drive and sign in. HushVault asks for the `drive.file` permission, so it only sees files it created. You can add several accounts.

## Connect Cloudflare R2

The free tier includes 10 GB. Cloudflare asks for a payment card before it enables R2, even on the free tier.

1. Create a Cloudflare account and open R2 in the dashboard.
2. Create a bucket.
3. Create an R2 API token with Object Read & Write, limited to that bucket.
4. Copy the Account ID, the Access Key ID and the Secret Access Key.
5. In HushVault go to Settings > Storage spaces > Cloudflare R2 and enter those three values and the bucket name.
6. Set the size limit in GB (default 10). Uploads to the bucket stop at this limit, so keep it at or below your plan. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/).

## Connect S3-compatible storage

Any provider that speaks the S3 API works, for example Backblaze B2, IDrive e2, Synology C2, Oracle Cloud, Tigris or a MinIO server. Free tiers and prices differ per provider and change, so check your provider's current terms before you rely on one.

1. Create a bucket and an access key limited to that bucket, with read and write access. The provider's console shows the key ID and the secret once.
2. Find the endpoint on the bucket page or in the provider's S3 documentation, for example `https://s3.us-west-004.backblazeb2.com`. It must start with `https://`.
3. Find the region, such as `us-west-004`. If the provider does not name one, enter `auto`.
4. In HushVault go to Settings > Storage spaces > S3-compatible storage and enter the endpoint, region, bucket name, access key ID and secret access key.
5. Set the size limit in GB (default 10). Uploads to the bucket stop at this limit, so keep it at or below your plan.

## Security and privacy

- Cloud copies, thumbnails and the catalog are encrypted on the phone before upload with AES-256-GCM.
- The vault key is wrapped by a key derived from your password (scrypt) and again by the recovery key. The password is never stored. If you lose both, the data is gone.
- A storage provider can still see that the account holds a HushVault vault, random file names, the sizes and times of the encrypted files, and `vault.json`. Names, types and sizes of your media stay inside the encrypted data.
- Files on the phone are not encrypted by HushVault. They are plain files in app-private storage, and the app lock only controls access inside the app. A rooted or compromised device can read them.

Details are in [docs/SECURITY.md](docs/SECURITY.md).

## Build from source

You need Node 20 or later, a JDK and the Android SDK. With a device or emulator connected:

```bash
npm install
npm start
npm run android
```

Run the tests with `npm test`; the other checks are in the `scripts` of `package.json`.

A release build needs your own keystore: `android/app/keystore.properties` and `android/app/release.keystore`. Both are gitignored.

To publish a release, raise `version` in `package.json` and `versionCode` in `android/app/build.gradle`, commit to `main`, then push a tag with the same version:

```bash
git tag v1.2.0
git push origin v1.2.0
```

GitHub Actions tests, builds, signs and publishes the APK. The key is in the repository secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.

Google sign-in uses Google Play services authorization with the `drive.file` scope. In your own build it only works if you create a Google Cloud OAuth client of type Android for your package name and signing key, and enable the Google Drive API.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Testing](docs/TESTING.md)

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE).
