# Requirement audit

| Requirement                       | Evidence                                                       | Status                                                     |
| --------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| RN Android app and browser target | `android/`, `web/`, RN 0.81.4, Vite config                     | Implemented, installed and launched on device              |
| Import photos and videos          | `src/screens/VaultScreen.tsx`, `src/platform/mediaPicker.ts`   | Implemented, device check pending                          |
| Encrypt before local write        | `src/crypto/vault.ts`, `src/repositories/VaultRepository.ts`   | Automated                                                  |
| Encrypted local copy              | Private `VeilboxVault` directory and object envelopes          | Automated plus manual device check                         |
| Avoid gallery indexing            | `.nomedia` creation in `privateFileSystem.ts`                  | Code present, device check pending                         |
| Password unlock and fallback      | `src/domain/vaultSession.ts`, `WelcomeScreen.tsx`              | Automated crypto tests, device check pending               |
| Biometrics where available        | Keychain access control and biometric prompt boundary          | Code present, device check pending                         |
| Local dummy provider E2E          | `LocalDummyStorage`, `vault.test.ts`                           | Automated                                                  |
| Google Drive sync                 | `GoogleDriveStorage`, `__tests__/google-drive-storage.test.ts` | Automated end to end against a real server                 |
| WebDAV sync                       | `WebDavStorage`, `__tests__/webdav-storage.test.ts`            | Automated end to end against a real server                 |
| S3 sync                           | `S3Storage`, `__tests__/s3-storage.test.ts`                    | Automated end to end, real SigV4 signature                 |
| Dropbox sync                      | `DropboxStorage`, `__tests__/dropbox-storage.test.ts`          | Automated end to end against a real server                 |
| Mega sync                         | Not implemented                                                | Proprietary protocol, out of scope this round              |
| Random object IDs                 | `VaultRepository.newObjectId`                                  | Automated through repository path                          |
| Manifest encryption               | `manifestRepository.ts`                                        | Automated                                                  |
| Tamper and wrong password failure | `vault.test.ts`                                                | Automated                                                  |
| Duplicate handling                | `vault-repository.test.ts`                                     | Automated                                                  |
| Lock behavior                     | `LockManager`, `import-and-lock.test.ts`                       | Automated, app timer device check pending                  |
| Background screen protection      | `MainActivity.kt` `FLAG_SECURE`                                | Code present, device check pending                         |
| Icon                              | `assets/hushvault-logo.png`, Android launcher resource         | Implemented                                                |
| No em dash                        | `npm run scan:em-dash`                                         | Release gate                                               |
| No secrets                        | `npm run scan:secrets`                                         | Release gate                                               |
| Guide page                        | `docs/guide.html`, `guide-smoke.mjs`                           | Automated smoke                                            |
| Android build                     | Gradle wrapper and project                                     | Release build succeeded, installed on device               |
| Release signing                   | `android/app/build.gradle`, `android/app/keystore.properties`  | Real keystore, verified via `apksigner`                    |
| Video playback                    | `MediaDetailScreen.tsx`/`.web.tsx`, `react-native-video`       | Implemented, not yet exercised with a real video on device |
| Persisted lock timeout            | `platform/lockPreferences.ts`/`.web.ts`                        | Automated                                                  |

## Manual checks still required

Biometric enrollment and password fallback, document provider imports, gallery indexing, large video import memory behavior, background lock, screenshot prevention, and playing a real video file all still need a manual pass on the connected device. The app was installed and launched successfully (screenshot-verified, no crash) but only the Welcome screen was exercised this run. None of the four cloud connectors have been tested against a real hosted account, only against real local test servers.
