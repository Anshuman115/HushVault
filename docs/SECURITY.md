# Security

## Encryption

HushVault uses AES-256-GCM from `@noble/ciphers`. Every envelope has a 12-byte random nonce, authenticated associated data, an algorithm version, and base64 encoded ciphertext. Media gets a random per-object 32-byte key. The object key is wrapped by the vault key with authenticated encryption. The manifest is encrypted with the vault key.

The password is never stored. A random 16-byte salt and explicit scrypt parameters are stored with the wrapped key:

- N: 16384
- r: 8
- p: 1
- derived key length: 32 bytes

These parameters are an MVP baseline and must be benchmarked on low-RAM target devices before release. A later release can increase the work factor through versioned migrations.

## Local isolation

Encrypted objects and the manifest live below the app documents directory in `HushVaultData`. The directory contains `.nomedia` so Android gallery indexers do not treat the encrypted files as user media. A picker temporary copy is removed after import where the platform permits it.

`FLAG_SECURE` is set on the Android activity. This helps prevent screenshots and recent-task previews. It is not a guarantee against a compromised operating system or cameras pointed at the screen.

## Key storage

The password-derived key exists only during unlock. The vault key exists in memory while the vault is open. The optional biometric item is stored through `react-native-keychain`, which delegates to Android Keystore-backed protection. Password fallback is not removed.

## Failure behavior

- Wrong passwords fail with a generic rejection.
- GCM authentication failures fail closed with no plaintext return.
- Unsupported envelopes and mismatched associated data fail closed.
- Writes use a temporary path and rename to reduce interrupted-write damage.
- Duplicate content is detected by a SHA-256 digest before a new object is written.
- Delete removes the manifest entry and attempts to remove the object file. Flash storage remnants cannot be guaranteed to be unrecoverable.

## Video playback and temporary plaintext

Video is decrypted to a temporary plaintext file under the app cache directory (`platform/writeTempPlaintext`) so the native player can stream it instead of holding a full base64 copy in JS memory. The file is deleted when the detail screen unmounts. This means decrypted video plaintext exists on disk, outside the encrypted vault, for the duration of playback. It is not written to the `.nomedia`-protected vault directory and is deleted immediately after, but a device compromise or crash during playback could leave it recoverable until the OS reclaims cache space. The web build uses an in-memory Blob URL instead, which never touches disk.

## Residual leakage and limits

A provider can see object IDs, object sizes, upload timing, and account metadata. The provider cannot decrypt objects using the data in the object envelope alone. A rooted device, memory capture while unlocked, malware, or a compromised dependency can defeat this model. HushVault makes no absolute zero-knowledge or deletion claim.

Password loss means data loss in the MVP. There is no fake reset flow. A future recovery key must be designed and reviewed before implementation.

## Release signing

Release builds are signed with a dedicated keystore at `android/app/release.keystore`, generated locally and never committed (`*.keystore` is gitignored except the throwaway `debug.keystore`). Its store/key password and alias live in `android/keystore.properties`, also gitignored. If that file is absent, the release build is left unsigned rather than silently falling back to the shared public debug key. Treat `keystore.properties` and the keystore file as secrets: losing them means losing the ability to publish updates under the same app signature; leaking them means anyone can sign as HushVault.
