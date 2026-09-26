# Google Play release notes

## Current posture

HushVault is a React Native MVP with an Android app and a browser target for development and UI verification. The Android local vault path is useful now, but cloud connectors are not ready to be advertised as connected services. A Play Store release needs a workstation or CI runner with Java, Android SDK, signing configuration, and device validation.

## Before publishing

- Set a final application ID and signing setup outside source control.
- Build and install a release APK, then build an AAB.
- Test on supported Android versions and low-RAM hardware.
- Verify picker imports photos and videos from local storage and document providers.
- Verify the encrypted vault directory is not indexed by normal gallery apps.
- Verify biometric prompt, password fallback, lock timeout, background lock, and screenshot protection.
- Verify no broad media permission is requested when the system picker is sufficient.
- Provide a privacy policy describing on-device encryption, optional ciphertext storage, visible residual metadata, diagnostics, and deletion limits.
- Complete provider OAuth, WebDAV, and S3 integration tests before exposing those options as production sync.
- Add a recovery key only after threat-model review. Never add a fake reset flow.

## Data safety wording

The app stores user-selected photos and videos locally in encrypted form. Optional remote providers receive encrypted objects, but can still observe account metadata, object size, and timing. The app does not operate a hosted plaintext backend.

## Credentials

Client secrets, signing keys, OAuth refresh tokens, S3 secrets, and WebDAV passwords must be supplied through secure build or runtime configuration. None belong in this repository.
