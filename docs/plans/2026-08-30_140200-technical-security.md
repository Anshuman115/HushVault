# HushVault Technical and Security Plan

Date: 2026-08-30

## Goal

Choose a maintainable React Native baseline with a small native boundary and a testable encryption and storage core.

## Stack

- React Native Android project with TypeScript.
- React Navigation native stack for real screen transitions.
- `@noble/ciphers` for AES-256-GCM and `@noble/hashes` for scrypt and SHA-256.
- `react-native-get-random-values` for cryptographic randomness.
- `react-native-fs` for app-private files and `.nomedia`.
- `react-native-keychain` for a Keystore-backed wrapped vault key reference.
- `react-native-document-picker` for Android imports.
- Jest and React Native Testing Library for logic and UI boundaries.

The cryptographic core remains dependency-injected and runnable in Node tests. Native modules are adapters, not hidden global state.

## Encryption envelope

- Password setup creates a random 16-byte salt and a random 32-byte vault key.
- The password derives a 32-byte wrapping key through scrypt with explicit parameters documented in `docs/SECURITY.md`.
- The vault key is wrapped with AES-256-GCM using a random nonce.
- Each media object uses a random 32-byte data key and AES-256-GCM with a random nonce. The object ID is unrelated to its original filename.
- The manifest stores object IDs, encrypted metadata fields, MIME type, display date, byte size, and content digest. The manifest itself is encrypted.
- The local implementation writes a temporary file and renames it after the authenticated ciphertext is complete.

## Native boundaries

- `react-native-keychain` stores only a small vault configuration reference, never passwords or plaintext media.
- Files live below the app documents directory and a `.nomedia` marker is created in the vault root.
- Biometrics unlock access to the stored wrapped-key reference where the platform permits it. Password unlock remains available.
- App background protection uses React Native state listeners and a native-friendly screen shield hook where practical. The app never logs secrets or media bytes.

## Storage boundaries

`StorageProvider` defines upload, download, list, delete, and metadata operations. `LocalDummyStorage` is deterministic and complete. Google Drive, WebDAV, and S3 adapters validate configuration, use object IDs, and return a clear not-connected error until credentials and integration code are supplied. No connector reports a successful remote call without a real response.

## Threat model notes

Protected: plaintext at rest in the app vault, accidental gallery indexing, casual access after lock, and tampered ciphertext detection.

Not fully protected: a compromised or rooted device, screen capture before the app hides, file size and timing metadata visible to a remote provider, memory scraping while unlocked, and secure flash deletion guarantees.

## Verification

- Unit tests cover round trips, wrong passwords, tampering, manifest recovery, object IDs, interrupted writes, duplicates, and provider contracts.
- Manual checks cover Android permissions, biometric fallback, background lock, gallery visibility, picker validation, and storage setup wording.
- Secret scanning checks tracked files and Android resources for key-like material.
