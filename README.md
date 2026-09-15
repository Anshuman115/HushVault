# HushVault

HushVault is a local-first React Native vault for Android and the browser. It encrypts media before local persistence, keeps a protected copy in platform storage, and leaves cloud storage behind a provider interface.

## What works now

- Create and unlock a vault with a password.
- Unlock with Android biometrics when the device and Keystore support it, with password fallback.
- Import photos and videos from the Android document picker.
- Encrypt media with AES-256-GCM before writing it to the vault.
- Encrypt the manifest and use random object IDs.
- Avoid gallery indexing with app-private storage and `.nomedia`.
- Detect duplicate content.
- Browse imported items, preview photos, and play video, and remove local copies.
- Persist the lock-timeout preference across app restarts.
- Use LocalDummyStorage in tests and development.
- Sync to WebDAV, Google Drive, Dropbox, OneDrive, Box, Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO, or another S3-compatible endpoint. Each adapter uses random object IDs and sends ciphertext only.
- Use the provider hub to choose on-device storage, encrypted folder export, consumer account sign-in, or advanced storage setup. Google Drive, Dropbox, OneDrive, and Box use OAuth with PKCE when their public client IDs are configured.
- The provider adapters are tested end to end against real local protocol-shaped HTTP servers. Hosted account sign-in still needs the provider app registrations and has not been claimed as live-tested.
- Sign release builds with a dedicated, gitignored release keystore instead of the shared debug key. Verified against a real build: signed, installed, and launched on a physical Android device.

## Run

```bash
npm install
npm start
npm run android

# Browser target
npm run web
# Open http://127.0.0.1:4173
```

The Android build needs Java, the Android SDK, Gradle wrapper access, and a connected device or emulator. See `BUILD_STATUS.md` for the exact result from this run.

## Quality checks

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run guide:smoke
npx playwright install chromium
npm run guide:browser
npm run scan:secrets
npm run scan:em-dash
```

## Important limits

HushVault is not a hosted zero-knowledge service. Optional providers receive ciphertext, but object sizes, timing, and provider-side account metadata remain visible. A compromised or rooted device can defeat local protections. Secure deletion of flash storage cannot be guaranteed. Password loss means data loss in this MVP. Video playback writes a temporary plaintext file to the app cache while a video is open, deleted when you leave the screen; see `docs/SECURITY.md` for the detail. OAuth sign-in is setup-required until provider client IDs and callback registrations are installed.

Read the documentation index at `docs/INDEX.md` or open `docs/guide.html` for the guided overview.
