# Testing

## Commands

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run scan:secrets
npm run scan:em-dash
```

Kotlin compile check, from `android/`: `./gradlew :app:compileDebugKotlin`. Kotlin unit tests, from `android/`: `./gradlew :app:testDebugUnitTest`.

## What the tests cover

- Screens are rendered with `@testing-library/react-native`; native modules are replaced with `jest.mock` fakes.
- `hushvault-vault-ui.test.tsx` drives import (including duplicates and a cancelled picker), sorting, custom order, opening photos and videos, upload progress and summaries, download, and the remove and delete actions through the in-memory library and cloud fakes.
- `add-bucket.test.tsx` (the R2 and S3 forms), `storage-spaces.test.tsx`, `open-vault.test.tsx` and `cloud-thumbnails.test.tsx` cover connecting and disconnecting accounts, opening an existing vault on a new phone, and Cloud only thumbnails (cached URIs and the four-load limit).
- `library-store.test.ts`, `library-events.test.tsx` and `library-unlock.test.tsx` cover the JavaScript library store: one load, change events applied by version, stable items, order and folders, screens that follow an event without reloading, and no read on focus or after a lock.
- `catalog-publish.test.ts` covers the debounced catalog publish after edits and its flush when the app goes to the background.
- `recovery-unlock.test.ts` covers unlocking with the recovery key and republishing `vault.json`.
- `vault.test.ts`, `recovery-key.test.ts` and `recovery-key-export.test.ts` cover key wrapping, wrong passwords, tampered envelopes and the recovery key.
- Lock behavior, lock preferences and gallery ordering have their own unit tests.
- Kotlin unit tests (`android/app/src/test`): `CloudCryptoTest` (chunked encryption), `CloudEngineTest` with `FakeDrive` and `FakeLibrary` (upload, parallel photos and lone videos, cancel, resume, download, remove, delete, catalog merge, Cloud only thumbnail disk reuse), `GoogleDriveSpaceTest` (Drive requests against a mock web server, including multipart uploads and parallel deletes), `SigV4Test` (AWS published signing examples), `S3SpaceTest` and `S3CloudEngineTest` with `FakeS3` (S3 requests, multipart upload and resume, DeleteObjects batches, listings, key and bucket errors, an old-shape `r2` record opening with the Cloudflare endpoint and region, an `s3` space signing for its own region and host, the https-only endpoint rule), `GoogleAccountTest`, `SpaceStoreTest`, `LibraryStoreCloudTest` (catalog changes for cloud state), `LibraryChangeTest` (the change events `LibraryStore` emits) and `VaultKdfTest`.

## Device-only checks

Google sign-in, the upload notification and job, uploads of large files, picker behavior, thumbnails and dates from real files, playback and seeking, Gallery app visibility, biometric enrollment, background lock and screenshot protection need a physical device or emulator.
