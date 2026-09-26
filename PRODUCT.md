# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

Everyday privacy-minded Android users who keep personal photos and videos on their phone and want them out of the cloud and out of the system gallery. They are not security professionals. They use the app in short, private moments: adding something they do not want surfaced, checking that it is safe, and moving on. The browser target exists for development and UI verification, not as the primary audience.

## Product Purpose

HushVault is a local-first private vault for photos and videos. It encrypts media on the device before anything else happens, stores it in app-private storage the system gallery does not index, and treats cloud sync as optional. Success means a user trusts that their private media is genuinely private without having to become an expert.

## Positioning

Local-first encryption with no account required. Media is encrypted on the device first; remote providers are optional and receive ciphertext only. No hosted zero-knowledge backend, no sign-up, no plaintext server.

## Operating Context

- Android document picker imports photos and videos; files are encrypted and written to app-private storage with a `.nomedia` marker.
- A password creates or unlocks the vault. Password loss means data loss; there is no reset.
- Optional biometric unlock sits behind Android device authentication, with password as the fallback.
- Optional sync to WebDAV, Google Drive, S3-compatible storage, or Dropbox. Each receives encrypted objects only.
- The app auto-locks after a timeout and when it leaves the foreground; `FLAG_SECURE` blocks screenshots and recent-task previews.
- The low-RAM Android MVP is the performance target.

## Capabilities and Constraints

- Confirmed: vault create/unlock, biometric unlock, encrypted import, duplicate detection, browse, photo preview, video playback, remove local copy, lock timeout, optional provider sync.
- Confirmed limits: no password reset; flash deletion cannot be guaranteed; providers can observe object size, timing, and account metadata; video playback writes a temporary plaintext file during playback.
- The cloud connectors are real protocol implementations but are not yet production-hardened.
- The UI is React Native shared between Android and a browser target.

## Brand Commitments

- Name: HushVault.
- Leaf-lock mark (`assets/hushvault-logo.png`) and its ivory, sage, and forest palette are the product identity.
- Voice is calm, plain, and honest about limits. It never oversells security or hides a tradeoff.

## Evidence on Hand

- Working Android + browser app with real crypto, repository, and provider boundaries.
- Documentation set under `docs/`, including security model, architecture, and an audit.
- Existing theme tokens in `src/theme.ts`; one icon asset.
- No testimonials, customers, benchmarks, or press. Future work must not fabricate them.

## Product Principles

1. Privacy is the default, not a setting.
2. Say the honest thing, including the limits.
3. The vault should feel quiet and trustworthy, never clinical or loud.
4. Fewer, clearer actions beat dense control surfaces.
5. Local-first always works; the network is optional.

## Accessibility & Inclusion

- Core flows must remain usable with a screen reader and with large text sizes.
- Touch targets should meet Android's minimum sizing.
- Error and status messages must not rely on color alone.
