# HushVault

Private photo and video vault for Android, built with React Native 0.89 (new architecture) and TypeScript, with Kotlin native modules. Media lives on the phone in app-private storage behind an app lock (password or fingerprint). Uploaded items also live as encrypted copies in Google Drive accounts the user connects. There is no HushVault backend and no HushVault account.

## Commands

- Install: `npm install` (Node 22.11+)
- Run: `npm start`, then `npm run android` with a device or emulator connected
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Format: `npm run format` (check only: `npm run format:check`)
- All tests: `npm test`; one file: `npx jest __tests__/<name>.test.ts`
- Repo scans: `npm run scan:em-dash`, `npm run scan:secrets`
- Kotlin compile check, from `android/`: `./gradlew :app:compileDebugKotlin` (takes minutes; run it only after Kotlin changes)

## Layout

- `src/screens`, `src/components`, `src/theme.ts`, `src/navigation`: UI. Style with the tokens in `src/theme.ts` (colors, spacing, type).
- `src/domain`: pure app logic with no React or native imports.
- `src/crypto`: vault key derivation (scrypt), AES-256-GCM envelopes, recovery key.
- `src/platform`: thin wrappers over native modules and React Native libraries. `localLibrary.ts` is the only code that touches the `LocalLibrary` native module; `cloudVault.ts` is the only code that touches the `CloudVault` native module.
- `android/app/src/main/java/com/hushvault`: Kotlin native modules, registered in `MainApplication.kt`. `library/` owns the media library: plain files and a `catalog.json` under `filesDir/library`, written only by `LibraryStore`, whose methods are synchronized and which the library module, the cloud module and the upload job share. `cloud/` holds the cloud engine, the Google Drive storage space, the upload job and `CloudVaultModule`; it changes the catalog only through `LibraryStore`.
- `__tests__`: Jest tests, `<area>.test.ts(x)`.

## Security rules

- Cloud storage receives ciphertext only. Remote file names are random ids; names, MIME types and sizes stay inside encrypted payloads, never in paths or provider metadata.
- Encryption associated-data labels (`hushvault-*`) and storage keys are part of the data format. Change them only as a deliberate format change.
- Keep OAuth scopes minimal: Google `drive.file`, Dropbox app folder, OneDrive `Files.ReadWrite.AppFolder`. Broader scopes trigger Play Store restricted-scope review.
- Release signing reads `android/app/keystore.properties` and `android/app/release.keystore`. Both are gitignored; leave them untouched and never print their contents.
- Publish by pushing a version tag (see the README). `.github/workflows/release.yml` signs with the key in the repository secrets. Do not build and upload a release APK by hand, and never create a new key.

## Code style

- Prettier: single quotes, trailing commas, no parens on single arrow params. ESLint: `@react-native` config.
- Named exports; function components with hooks.
- Smallest change that solves the task; delete code that becomes unused rather than keeping it around.
- Comments only where the reason is not obvious from the code (a platform quirk, a security decision).
- No em dashes in tracked files; `npm run scan:em-dash` enforces it.
- Docs and comments describe the current implementation only.

## Testing

- Test behavior through public surfaces: render screens with `@testing-library/react-native`, call module APIs, assert what the user sees or what lands in storage.
- Replace native modules with `jest.mock` fakes; see existing tests in `__tests__` for the pattern.
