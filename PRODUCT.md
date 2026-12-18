# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

Everyday privacy-minded Android users who keep personal photos and videos on their phone and want them out of the system gallery. They are not security professionals. They use the app in short, private moments: adding something they do not want surfaced, checking that it is safe, and moving on.

## Product Purpose

HushVault is a private vault for photos, videos and PDFs. It keeps media in app-private storage the system gallery does not index, behind a password or fingerprint lock, and opens it instantly. Success means a user trusts that their private media stays private without having to become an expert.

## Positioning

No account, no backend, no sign-up. Media stays on the phone behind the app lock.

## Operating Context

- Android 14 and later.
- The Android document picker imports photos, videos and PDFs into app-private storage. Import keeps a copy and does not remove the original from the phone's gallery.
- A password creates or unlocks the vault. The recovery key is the only way back if the password is lost.
- Optional fingerprint unlock sits behind Android Keystore, with the password always available.
- The app auto-locks after a timeout and when it leaves the foreground; `FLAG_SECURE` blocks screenshots and recent-task previews.
- Low-RAM Android phones are the performance target.

## Capabilities and Constraints

- Vault create and unlock, fingerprint unlock, recovery key, import with duplicate detection, thumbnails, gallery sorting, instant photo view and video playback, delete, lock timeout.
- Media files are not encrypted by HushVault; a rooted or compromised phone can read them. Flash deletion cannot be guaranteed.

## Brand Commitments

- Name: HushVault.
- Leaf-lock mark (`assets/hushvault-logo.png`) and its ivory, sage, and forest palette are the product identity.
- Voice is calm, plain, and honest about limits. It never oversells security or hides a tradeoff.

## Evidence on Hand

- Working Android app with the app lock and local library.
- Documentation under `docs/`: architecture, security model, testing.
- Existing theme tokens in `src/theme.ts`; one icon asset.
- No testimonials, customers, benchmarks, or press. Future work must not fabricate them.

## Product Principles

1. Privacy is the default, not a setting.
2. Say the honest thing, including the limits.
3. The vault should feel quiet and trustworthy, never clinical or loud.
4. Fewer, clearer actions beat dense control surfaces.

## Accessibility & Inclusion

- Core flows must remain usable with a screen reader and with large text sizes.
- Touch targets should meet Android's minimum sizing.
- Error and status messages must not rely on color alone.
