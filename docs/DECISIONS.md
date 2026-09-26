# Decisions and deviations

Date: 2026-08-30

## Decisions

1. React Native 0.81.4 was selected from the stable CLI template available during the run. It keeps the Android project conventional and ready for local workstation builds.
2. Navigation uses React Navigation native stack instead of a larger application framework.
3. AES-256-GCM and scrypt use small, focused Noble packages so the crypto core can run in Node tests and share behavior with the app.
4. The app uses the renamed `@react-native-documents/picker` package rather than the deprecated package name.
5. The vault uses app-private storage and `.nomedia` instead of broad gallery permissions.
6. Remote providers are boundary-only in this run. A class that throws honestly is preferable to a fake green network path.
7. Video preview is metadata-only in the first MVP. Avoiding a large playback dependency protects the low-RAM target while preserving import and encrypted storage.
8. The HushVault identity uses the supplied leaf-lock logo in the app surfaces and Android launcher resource.
9. The UI was redesigned around a calm HushVault system: warm ivory surfaces, forest security states, sage accents, rounded cards, pill actions, and system sans-serif typography. Material 3 still governs Android structure and navigation; the visual system is recorded in `DESIGN.md` and `.impeccable/design.json`; product truth is in `PRODUCT.md`.

## Deviations from plans

- The technical plan described a small Keychain configuration reference. The implementation stores the wrapped vault configuration in Keychain and stores an optional biometric-protected copy of the vault key there. This keeps the password out of storage while allowing biometric unlock, but it needs a device review before release.
- The UI currently keeps lock timeout as a simple in-session choice and defaults the automatic lock to five minutes. Persisting a user-selected timeout is follow-up work.
- The cloud adapters validate and expose their credential boundaries but do not perform network requests. This is intentional because no provider credentials or integration test environments were authorised for this run.
- The standalone guide keeps its dependency-free smoke check and also has a Playwright browser check. The React Native Web target now has a separate Playwright smoke test for real app navigation, browser file input, vault creation, locking, unlocking, and rendering.
- The browser target uses IndexedDB, local storage, browser file input, and a small custom navigator. Android keeps native filesystem, picker, Keystore, biometrics, and native stack behavior.
- The unused iOS files from the upstream RN template were moved to recoverable trash. They are not part of the product tree.

## Open risks

- Pure JavaScript scrypt and large base64 media reads need target-device benchmarking.
- Secure deletion remains platform-limited.
- Provider implementations need signed requests, retry-safe resumable uploads, token lifecycle handling, and real server tests.
- A recovery key design is not yet implemented.
