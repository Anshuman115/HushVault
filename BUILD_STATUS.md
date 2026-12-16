# HushVault build status

## HushVault cleanup verification, 2026-09-26

Run on the local MacBook working copy at `/Volumes/AnshumanSSD/Hobby_Projects/HushVault` after the history was split into themed commits, dead code was removed, and warnings were cleared.

- `npm run typecheck` -> PASS, exit code 0.
- `npm run lint` -> PASS, exit code 0 with no warnings. The 16 warnings reported earlier are cleared: floating promises now settle explicitly, the control-character rule is a named helper shared through `src/providers/pathSafety.ts`, and one shadowed `provider` binding was renamed.
- `npm run format:check` -> PASS, all matched files use Prettier style. `.superpowers/` and `.impeccable/` are ignored, so agent scratch copies no longer fail the check.
- `npx jest --runInBand --silent` -> PASS, 55 suites and 276 tests. `jest.config.js` now ignores agent scratch directories, so the 28 duplicated baseline suites (84 duplicated tests) no longer run. Run Jest through `npm test` or with `--runInBand`: parallel workers make the heavy UI render suites exceed the 5 second per-test budget.
- `npm run web:build` -> PASS, production bundle written to `dist-web`.
- `npm run web:smoke` -> PASS against `npm run web:preview`. Headless Chromium read the HushVault title, rejected a short password, created and unlocked a vault, opened Settings, locked and unlocked again, imported a PNG, reported no page errors, and completed the scroll probe.
- `npm run guide:smoke` -> PASS, 6 sections and 16 scroll steps.
- `npm run guide:browser` -> PASS, title `HushVault guide`, 6 sections, scroll `0->2837`.
- `npm run scan:secrets` -> PASS, 267 tracked files checked.
- `npm run scan:em-dash` -> PASS, 267 tracked files checked.
- Removed dead code with zero references from source and tests: `src/components/AppHeader.tsx`, `src/components/Folder.tsx`, `src/components/LampGlow.tsx`, `src/platform/codegenNativeComponent.web.ts`, `assets/hushvault-icon.svg`, `concatBytes` in `src/crypto/encoding.ts`, and `syncPhotos`, `syncVideos`, and `hasDigest` in the storage layer.
- Prerequisite discovered: `npx playwright install chromium` had never been run on this machine, so the browser checks needed a one time 178.7 MiB browser download before they could pass.
- Not re-verified in this run: `./gradlew :app:assembleDebug`. The toolchain is present (Java 17, Android SDK at `/Volumes/AnshumanSSD/Android/Library/sdk`, `local.properties` set) and all six Kotlin packages are registered in `MainApplication.kt`, but no Android build or device pass was performed here.
- Still open: live consumer provider sign in needs real client IDs. `src/auth/oauthClients.ts` keeps an empty `clientId` for Google Drive, Dropbox, OneDrive, and Box, so `getOAuthClient` fails honestly instead of pretending to sign in. `src/providers/microsoftSession.ts`, `oneDriveRoot.ts`, `webdavSetup.ts`, `s3Setup.ts`, `connectionManager.ts`, `restoreSnapshot.ts`, and `uploadSnapshot.ts` are implemented and test covered but not yet wired into the app path.

## HushVault provider hub verification, 2026-09-15

- `npm test -- --runInBand --silent` -> PASS, 28 suites and 84 tests.
- `npm run typecheck` -> PASS, exit code 0.
- `npm run lint` -> PASS, exit code 0 with no warnings.
- `npm run web:build` -> PASS, Vite production bundle written to `dist-web`. Vite reported its existing config-loader and large-chunk warnings.
- `npm run web:smoke` -> PASS, headless Chromium created and unlocked a vault, opened Settings and Cloud Storage, locked and unlocked again, imported a PNG, and completed the scroll probe.
- `npm run scan:secrets` -> PASS, 121 tracked files checked.
- `npm run scan:em-dash` -> PASS, 121 tracked files checked.
- `./gradlew :app:assembleDebug` -> PASS, Android debug APK assembled successfully.
- Wi-Fi ADB device check -> BLOCKED, no device was listed. The discovered Samsung SM-S911B service was not reachable on its advertised port. No APK was installed and no vault data was cleared.

Live Google Drive, Dropbox, OneDrive, and Box sign-in remains pending provider app registrations and non-empty client IDs. The app now presents hosted sign-in buttons and does not ask public users for raw access tokens.

Date: 2026-08-30
Workspace: `/home/ubuntu/workspace/hushvault`
Branch: `main`
Repository: Git repository confirmed. No commit or external push was made.

## Commands and exact results

- `node --version` -> PASS, `v22.23.2`
- `npm --version` -> PASS, `12.0.2`
- `npm install` -> PASS, dependencies installed. npm reported 7 moderate audit findings.
- `npm run typecheck` -> PASS, exit code 0.
- `npm run lint` -> PASS, exit code 0.
- `npm run format:check` -> PASS, all matched files use Prettier code style.
- `npm test -- --runInBand` -> PASS, 6 suites and 16 tests passed.
- `npm run guide:smoke` -> PASS, 6 sections and 16 scroll steps.
- `npx playwright install chromium` -> PASS, browser available locally.
- `npm run guide:browser` -> PASS, title `HushVault guide`, 6 sections, scroll `0->3026` in headless Chromium.
- `npm run web:build` -> PASS, Vite production bundle written to `dist-web`.
- `npm run web:smoke` -> PASS, headless Chromium created and unlocked a vault, opened Settings and Provider Setup, locked and unlocked again, imported a real PNG through the browser file chooser, and verified the rendered vault.
- `npm run scan:secrets` -> PASS, tracked source and documentation files checked.
- `npm run scan:em-dash` -> PASS, tracked source and documentation files checked and no U+2014 found.
- `npx react-native bundle --platform android --dev false --entry-file index.js --bundle-output /tmp/hushvault.bundle --assets-dest /tmp/hushvault-bundle` -> PASS, bundle and 19 asset files written. Metro emitted a non-fatal package exports warning for `@noble/hashes/crypto.js`.
- `npm audit --omit=dev --audit-level=high` -> WARN, exit code 0. npm reported 7 moderate findings in the React Native CLI dependency chain. No high or critical finding was reported. npm suggests a force upgrade outside the pinned CLI range, which was not applied.
- `CI=1 npm run android -- --no-packager` -> BLOCKED, exit code 1. Exact blockers: `adb: not found`, no emulator AVDs, and `JAVA_HOME is not set and no 'java' command could be found in your PATH`. `ANDROID_HOME` was also unset during environment inspection.
- `git diff --cached --check -- . ':(exclude)android/gradlew.bat'` -> PASS after excluding generated CRLF in the Windows wrapper. The wrapper itself is standard scaffold content.

## Independent review

An independent review initially failed the staged snapshot for release builds using the public debug signing key, unbounded deserialised KDF parameters, repository consistency edge cases, and the random source bootstrap. Repairs were made for release signing, KDF bounds, atomic cleanup, delete rollback, the `react-native-get-random-values` bootstrap, and the existing-vault overwrite path. The final automated checks above were run after those repairs.

## Known limitations

- Historical VPS limitation: no APK or AAB was produced there because Java, the Android SDK, adb, and an emulator or device were absent.
- Live consumer-provider OAuth callbacks still need registered client IDs and real accounts. No credentials or fake network success are included.
- Video detail shows metadata rather than playback in this low-RAM MVP.
- Biometric, picker, gallery indexing, screenshot protection, large media behavior, and release signing still need a physical Android or CI validation pass.
- Lock timeout selection is in-session and defaults to five minutes. A future version should persist the preference.
- An AGENTS.md repository instruction file could not be created because the protected-file approval prompt timed out. No alternate write was attempted.
- The unused iOS scaffold generated by React Native was moved to recoverable trash at `/home/ubuntu/.trash/hushvault-ios-scaffold-20260830`; it is not part of the Android-only product tree.

## Key artefacts

- App composition: `/home/ubuntu/workspace/hushvault/App.tsx`
- Android project: `/home/ubuntu/workspace/hushvault/android`
- Crypto core: `/home/ubuntu/workspace/hushvault/src/crypto/vault.ts`
- Local repository: `/home/ubuntu/workspace/hushvault/src/repositories/VaultRepository.ts`
- Storage providers: `/home/ubuntu/workspace/hushvault/src/storage`
- Tests: `/home/ubuntu/workspace/hushvault/__tests__`
- Audit: `/home/ubuntu/workspace/hushvault/docs/AUDIT.md`
- Guide: `/home/ubuntu/workspace/hushvault/docs/guide.html`
- Original icon: `/home/ubuntu/workspace/hushvault/assets/hushvault-icon.svg`
- Plans: `/home/ubuntu/workspace/hushvault/docs/plans`
