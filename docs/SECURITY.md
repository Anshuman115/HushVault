# Security

## Encryption

HushVault uses AES-256-GCM from `@noble/ciphers` for the vault key. Every envelope has a 12-byte random nonce, authenticated associated data, an algorithm version, and base64 encoded ciphertext. A random vault key is wrapped by a password-derived key, and again by the recovery key. Media files and the library catalog on the phone are not encrypted. Cloud copies are encrypted separately (see Cloud storage).

The password is never stored. A random 16-byte salt and explicit scrypt parameters are stored with the wrapped key:

- N: 65536 for new vaults; unlock reads N from the stored config
- r: 8
- p: 1
- derived key length: 32 bytes

These parameters must be benchmarked on low-RAM target devices before release.

## Local isolation

Media lives as plain files below `filesDir/library` in app-private storage, which other apps cannot read on a normal device. The folder holds `media/`, `thumbs/`, `tmp/`, `catalog.json` and the `taken-at-checked` marker. Files are named by random ids. Android file-based encryption protects them at rest until the phone is first unlocked after boot. `android:allowBackup="false"` keeps them out of Android backups. The app lock gates access inside the app only: it does not stop a rooted device or malware from reading the files. Cached PDF page images are plain content in the app cache `pdf/` folder, deleted when the viewer closes and when the module starts.

`FLAG_SECURE` is set on the Android activity. This helps prevent screenshots and recent-task previews. It is not a guarantee against a compromised operating system or cameras pointed at the screen.

## Cloud storage

Uploads send ciphertext only. Each item, each thumbnail and the cloud catalog is encrypted with AES-256-GCM in 1 MiB chunks, under a key derived from the vault key with HKDF; item and thumbnail keys differ per item. Names, MIME types, sizes, dates and digests are inside the encrypted catalog. A storage provider sees the account, the `HushVault/<vaultId>/` folders, random file names, the sizes and upload times of the encrypted files, and `vault.json`. `vault.json` is the vault config: the vault key wrapped by the password-derived key and by the recovery key, with the scrypt parameters and salt. Anyone with access to the account can read it and try passwords offline, so the password must be strong.

OAuth access is limited to the Google `drive.file` scope: HushVault reaches only files it created. Connected accounts are kept in a file encrypted with an Android Keystore key.

A Cloudflare R2 or S3-compatible space is reached with an access key pair that the user pastes in; the S3 endpoint must be https, so requests are protected in transit. The provider sees the account or endpoint, the bucket, the `HushVault/<vaultId>/` object names, the sizes and times of the encrypted objects, and `vault.json`; names, types and sizes of media stay inside the encrypted payloads and no object carries custom metadata. The secret access key is stored only in the Keystore-sealed space file, is never logged, and signs requests without being sent. The token should be limited to the one bucket with Object Read & Write, so a leaked key reaches nothing else in the provider account.

Remove from cloud and Delete from both send delete requests to Drive or the bucket for the encrypted item and its thumbnail, and the catalog is rewritten without the item. Copies that Google keeps on its side are outside HushVault's control.

## Key storage

The password-derived key exists only during unlock. The vault key exists in memory while the vault is open; locking sets the app session to null, and the screens, which stay mounted under the lock screen, hold no copy of it. While the vault is unlocked the app also gives a copy of the vault key to the Kotlin `CloudSession`, so uploads and downloads can encrypt and decrypt. Locking clears the session, but an upload that is already running keeps its own reference to that copy until the run ends, so a running upload continues after the vault locks. It then holds the vault key in process memory for that time. The optional biometric item is stored through `react-native-keychain`, which delegates to Android Keystore-backed protection. Password fallback is not removed.

## Failure behavior

- Wrong passwords fail with a generic rejection.
- GCM authentication failures fail closed with no plaintext return.
- Unsupported envelopes and mismatched associated data fail closed.
- The catalog is written to a temporary file and renamed, and an item exists only once it is in the catalog. Imports stream into `tmp/` first; `tmp/` is emptied and files without a catalog entry are removed when the library starts, so an interrupted import leaves no partial item.
- Duplicate content is detected by a SHA-256 digest computed while the file is copied, before it joins the library.
- Delete removes the catalog entry, the media file and the thumbnail, and for an item in the cloud also its encrypted copy. Flash storage remnants cannot be guaranteed to be unrecoverable.
- Export to phone saves plain copies in `Pictures/HushVault` or `Movies/HushVault`, where the gallery and other apps with media access can read them. Exported copies are outside the app lock and are not removed when the item is deleted from the vault.
- Items in the cloud catalog read from a storage space are validated (ids, kinds, digests) before they reach a path or a Drive query.

## Limits

A rooted device, memory capture while unlocked, malware, or a compromised dependency can defeat this model. HushVault makes no absolute deletion claim. Password loss means data loss unless the recovery key was saved; there is no reset flow.

## Release signing

Release builds are signed with a dedicated keystore at `android/app/release.keystore`, generated locally and never committed (`*.keystore` is gitignored except the throwaway `debug.keystore`). Its store/key password and alias live in `android/app/keystore.properties`, also gitignored. If that file is absent, the release build is left unsigned rather than silently falling back to the shared public debug key. Treat `keystore.properties` and the keystore file as secrets: losing them means losing the ability to publish updates under the same app signature; leaking them means anyone can sign as HushVault.
