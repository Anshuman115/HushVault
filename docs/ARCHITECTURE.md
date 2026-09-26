# Architecture

## Runtime shape

The app is a React Native 0.81.4 TypeScript project with Android and browser targets. Android uses React Navigation native stack. The browser uses a small platform navigator because native-stack is not a reliable web boundary. The JavaScript layer owns product state, crypto orchestration, repositories, and provider selection. Kotlin is kept to the Android activity boundary where `FLAG_SECURE` prevents screenshots and recent-task previews from exposing the vault.

## Folder structure

```text
src/
  components/       Reusable controls and vault cards
  crypto/           AES-GCM envelopes, scrypt, encoding, randomness
  domain/           Import validation, lock rules, session lifecycle
  navigation/       Typed stack route definitions
  platform/         Android and browser filesystem, picker, secure config, and navigation adapters
  repositories/     Encrypted manifest and local vault object repository
  screens/          Welcome, vault, detail, settings, provider setup
  storage/          StorageProvider, local dummy provider, cloud boundaries
  theme.ts          HushVault visual tokens (colors, type, spacing, radius)
__tests__/          Unit, integration, contract, and UI smoke tests
docs/               Product, security, release, and plan documents
DESIGN.md           The HushVault design system (tokens plus rules)
PRODUCT.md          Durable product truth
android/            Android application and native boundary
assets/             Original icon source and self-hosted fonts
```

## Import flow

1. The document picker returns a content URI and metadata.
2. `validateImport` checks the URI scheme, media type, extension, and 512 MB size limit.
3. Android `keepLocalCopy` makes a temporary app-readable copy when needed.
4. The source bytes are read, digested, and checked against the encrypted manifest.
5. A random object ID and per-object key are generated.
6. AES-256-GCM encrypts the bytes. The object key is wrapped by the vault key.
7. The ciphertext is written to the private vault directory using a temporary file and rename.
8. The manifest is updated and encrypted.

## Unlock flow

The password derives a wrapping key through scrypt. That key unwraps the 32-byte vault key. The vault key never appears in logs or the manifest. If biometric unlock is enabled, a Keystore-backed Keychain item protects a base64 representation of the vault key behind Android device authentication. Password unlock remains the fallback.

## Dependency injection

`VaultRepository` receives a `PrivateFileSystem`. `StorageProvider` is an interface. Tests replace both with in-memory implementations, which keeps the security and data paths runnable without Android.
