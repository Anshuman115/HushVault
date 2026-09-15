# Testing

## Commands

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run guide:smoke
npm run web:build
npm run web:smoke
npm run scan:secrets
npm run scan:em-dash
```

## Automated coverage

- `vault.test.ts` covers AES-GCM round trips, wrong passwords, tampered ciphertext, encrypted manifest recovery, and the LocalDummyStorage CRUD contract.
- `vault-repository.test.ts` covers encrypted object storage, random object IDs, duplicate handling, reading, and deletion.
- `import-and-lock.test.ts` covers URI, type, extension, size, and lock timeout rules.
- `connector-boundaries.test.ts` covers honest cloud connector configuration boundaries for Google Drive, Dropbox, OneDrive, Box, and S3.
- `webdav-storage.test.ts` runs the WebDAV connector against a real local HTTP server (upload, list, download, metadata, delete, and credential rejection) rather than a mock.
- `google-drive-storage.test.ts`, `dropbox-storage.test.ts`, `onedrive-storage.test.ts`, and `box-storage.test.ts` run their adapters against real local protocol-shaped HTTP servers.
- `encrypted-folder-storage.test.ts` covers ciphertext and metadata sidecars in the local encrypted-folder adapter.
- `oauth.test.ts`, `oauth-platform.test.ts`, `provider-auth.test.ts`, and `provider-runtime.test.ts` cover PKCE, state validation, setup-required sign-in, refresh persistence, disconnect, and provider resolution.
- `sync.test.ts` covers per-item sync and `syncAllItems`, which continues past individual failures and reports a summary.
- `lock-preferences.test.ts` covers the persisted lock-timeout parsing, serialization, and cycling logic.
- `provider-config.test.ts` covers the persisted storage-provider configuration parsing and serialization.
- `media-extension.test.ts` covers the MIME-to-extension mapping used when writing a decrypted video to a temp file for playback.
- `App.test.tsx` renders the first-run prompt.
- `guide-smoke.mjs` checks required sections. `guide-browser-smoke.mjs` opens the standalone guide in Playwright headlessly and scrolls from the top to the bottom.
- `web-browser-smoke.mjs` opens the React Native Web app in headless Chromium, creates and unlocks a vault, visits Settings and Provider Setup, locks and unlocks again, imports a real PNG through the browser file chooser, and checks the rendered vault.
- `secret-scan.mjs` rejects common credential markers and high-confidence secret patterns in tracked text files.
- `em-dash-scan.mjs` rejects U+2014 anywhere in tracked repository text.

## Manual Android checks

A physical device or emulator is still needed for picker behavior, biometric enrollment and fallback, private gallery visibility, large media memory use, recent-task screenshot protection, OAuth browser callbacks after client registration, and installing the signed release build. WebDAV provider integration is covered automatically against a real server (see above); a real remote WebDAV account and hosted consumer provider account have not been tested. The 2026-09-15 Wi-Fi ADB attempt found no reachable device, so no APK was installed and no vault data was cleared. These are recorded as manual checks rather than invented as passed results.

## TDD evidence

Core slices were developed with a failing test first, followed by minimal implementation and a targeted passing run. The final full suite is the regression gate.

## Environment note

The VPS this project was originally built on had Node 22 and npm 12 but no `java`, `gradle`, `ANDROID_HOME`, or `adb`. On the current workstation, Java 17, the Android SDK, and `adb` with a connected device are all present, and an Android build was attempted (see `BUILD_STATUS.md` for the exact result).
