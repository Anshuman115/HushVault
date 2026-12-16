# HushVault

Private photo and video vault for Android, built with React Native 0.81 and TypeScript, with Kotlin native modules. Media lives on the phone behind an app lock (password or fingerprint). Copies sent to the user's own cloud accounts (Google Drive, Dropbox, OneDrive) are encrypted on the device first. There is no backend and no HushVault account.

## Commands

- Install: `npm install` (Node 20+)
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
- `src/repositories`: the local vault store.
- `src/auth`, `src/providers`, `src/storage`: cloud account sign-in and storage adapters.
- `src/platform`: thin wrappers over native modules and React Native libraries.
- `android/app/src/main/java/com/hushvault`: Kotlin native modules, registered in `MainApplication.kt`.
- `__tests__`: Jest tests, `<area>.test.ts(x)`.

## Security rules

- Cloud storage receives ciphertext only. Remote file names are random ids; names, MIME types and sizes stay inside encrypted payloads, never in paths or provider metadata.
- Encryption associated-data labels (`hushvault-*`) and storage keys are part of the data format. Change them only as a deliberate format change.
- Keep OAuth scopes minimal: Google `drive.file`, Dropbox app folder, OneDrive `Files.ReadWrite.AppFolder`. Broader scopes trigger Play Store restricted-scope review.
- Release signing reads `android/app/keystore.properties` and `android/app/release.keystore`. Both are gitignored; leave them untouched and never print their contents.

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
- Storage adapters are tested against local Node HTTP servers that speak the provider's API, not against mocked fetch calls.
