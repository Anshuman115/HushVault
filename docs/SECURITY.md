# Security

## Encryption

HushVault uses AES-256-GCM from `@noble/ciphers` for the vault key. Every envelope has a 12-byte random nonce, authenticated associated data, an algorithm version, and base64 encoded ciphertext. A random vault key is wrapped by a password-derived key, and again by the recovery key. Media files and the library catalog are not encrypted.

The password is never stored. A random 16-byte salt and explicit scrypt parameters are stored with the wrapped key:

- N: 16384
- r: 8
- p: 1
- derived key length: 32 bytes

These parameters are an MVP baseline and must be benchmarked on low-RAM target devices before release. A later release can increase the work factor through versioned migrations.

## Local isolation

Media lives as plain files below `filesDir/library` in app-private storage, which other apps cannot read on a normal device. The folder holds `media/`, `thumbs/`, `tmp/` and `catalog.json`, and contains `.nomedia` so Android gallery indexers do not treat the files as user media. Files are named by random ids. The app lock gates access inside the app only: it does not stop a rooted device, a backup extraction or malware from reading the files.

`FLAG_SECURE` is set on the Android activity. This helps prevent screenshots and recent-task previews. It is not a guarantee against a compromised operating system or cameras pointed at the screen.

## Key storage

The password-derived key exists only during unlock. The vault key exists in memory while the vault is open. The optional biometric item is stored through `react-native-keychain`, which delegates to Android Keystore-backed protection. Password fallback is not removed.

## Failure behavior

- Wrong passwords fail with a generic rejection.
- GCM authentication failures fail closed with no plaintext return.
- Unsupported envelopes and mismatched associated data fail closed.
- The catalog is written to a temporary file and renamed, and an item exists only once it is in the catalog. Imports stream into `tmp/` first; `tmp/` is emptied and files without a catalog entry are removed when the library starts, so an interrupted import leaves no partial item.
- Duplicate content is detected by a SHA-256 digest computed while the file is copied, before it joins the library.
- Delete removes the catalog entry, the media file and the thumbnail. Flash storage remnants cannot be guaranteed to be unrecoverable.

## Video playback

Photos and videos open directly from their stored file, so playback needs no temporary copy.

## Residual leakage and limits

A provider can see object IDs, object sizes, upload timing, and account metadata. The provider cannot decrypt objects using the data in the object envelope alone. A rooted device, memory capture while unlocked, malware, or a compromised dependency can defeat this model. HushVault makes no absolute zero-knowledge or deletion claim.

Password loss means data loss in the MVP. There is no fake reset flow. A future recovery key must be designed and reviewed before implementation.

## Release signing

Release builds are signed with a dedicated keystore at `android/app/release.keystore`, generated locally and never committed (`*.keystore` is gitignored except the throwaway `debug.keystore`). Its store/key password and alias live in `android/keystore.properties`, also gitignored. If that file is absent, the release build is left unsigned rather than silently falling back to the shared public debug key. Treat `keystore.properties` and the keystore file as secrets: losing them means losing the ability to publish updates under the same app signature; leaking them means anyone can sign as HushVault.
