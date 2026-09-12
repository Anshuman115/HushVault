# HushVault UI Revamp Design

Date: 2026-09-12
Status: Approved for implementation
Visual source: `/Users/anshumantripathy/Downloads/d215ce87-265a-4947-9239-d738b743fdb6.png`
Logo source: `/Users/anshumantripathy/Downloads/ChatGPT Image Sep 12, 2026, 08_21_19 PM.png`

## Goal

Replace the current Night Archive presentation with the HushVault visual
system shown in the supplied reference board. The redesign covers every
user-facing state while preserving the existing encrypted vault, media import,
local repository, biometric boundary, lock lifecycle, browser storage, and
cloud provider behavior.

The reference board is the canonical visual target. The supplied transparent
logo is the canonical brand mark. App-owned content should match the reference
at the same viewport dimensions; operating-system status bars and native picker
chrome remain platform-owned.

## Visual system

- Brand: HushVault, with the supplied green leaf-lock logo everywhere a mark is
  shown.
- Light surface: warm ivory background, white cards, dark green text, muted
  sage borders, and soft natural shadows.
- Dark surface: deep forest green background, pale sage text, and a soft cream
  logo treatment for unlock and locked states.
- Typography: humanist sans for headings and controls, restrained tracking for
  labels, and readable body text. Use a local font when it matches the source;
  otherwise use a stable system fallback.
- Shape: large rounded cards, pill controls, 48dp minimum touch targets, and
  restrained borders. Remove the existing manila-folder, typewriter, brass,
  and lamp-glow treatment.
- Tone: quiet, warm, private, premium, and plain. Avoid gradients, loud
  decoration, fake security claims, or invented activity data.

## Screen contract

1. Welcome: centered HushVault mark, privacy promise rows, primary Get Started
   action, and the supplied quiet-memory copy.
2. Create Vault: back control, centered mark, password fields, visible
   validation checklist, and Create Vault action.
3. Unlock: dark forest treatment, centered mark, biometric entry point, and
   password fallback.
4. Your Vault: compact branded header, settings and lock controls, Photos /
   Videos / All filter pills, responsive media grid, and floating import action.
5. Import Media: separate Photos & Videos and Select Files entry cards,
   supported-file checklist, and encrypted-before-saving explanation.
6. Media Detail: dark media viewer, title and item count, metadata sheet, and
   bottom actions for share, info, delete, and more where supported.
7. Settings: grouped Security, Storage, Appearance, and About rows with
   consistent disclosure controls and persisted lock-timeout behavior.
8. Cloud Backup: provider rows for Google Drive, Dropbox, WebDAV, and S3
   compatible storage, setup status, and ciphertext-only explanation.
9. Locked: dark forest background, centered logo, Vault Locked message, Unlock
   button, and password fallback.
10. Shared states: empty vault, importing, decrypting, provider error, invalid
    password, biometric unavailable, duplicate import, delete confirmation,
    and sync result must use the same light/dark surfaces and feedback rules.

## Architecture

- Add shared `BrandMark`, `AppHeader`, `BottomTabs`, `SurfaceCard`, `PillTabs`,
  `SettingRow`, `PrivacyFact`, and `MediaTile` primitives.
- Keep screen-specific behavior in the existing screen modules, but migrate
  repeated layout and typography into shared theme tokens and primitives.
- Keep Android and browser detail viewers platform-specific while sharing the
  same visual contract.
- Use the supplied transparent PNG as the source asset. Resize it at runtime
  for standard, compact, and dark variants. Only create an additional generated
  asset if the supplied mark cannot render cleanly at a required size.
- Keep cloud provider credentials in the existing platform configuration
  boundary. Do not move secrets into UI state beyond the current form lifetime.

## Data and behavior invariants

- Media remains encrypted before local persistence.
- Vault passwords are never stored in plaintext and password recovery remains
  unavailable.
- Existing import validation, duplicate detection, object IDs, manifest
  encryption, delete rollback, biometric fallback, lock timeout, and provider
  sync contracts remain intact.
- The UI must not fabricate media, metrics, provider success, or security
  guarantees. Sample media used for visual verification must be test-only or
  generated local assets.
- Destructive actions retain confirmation and clearly state the local deletion
  limitation.

## Verification

- Add or update component and screen tests for the new brand name, primary
  actions, validation states, filter selection, settings navigation, lock and
  unlock behavior, import states, and delete confirmation.
- Run formatter, typecheck, lint, unit tests, web build, browser smoke tests,
  and the repository's existing scans.
- Run the frontend design static audit and inspect the rendered browser target
  at narrow and wide viewports.
- Compare welcome, create, unlock, vault, detail, settings, cloud backup, and
  locked screens against the reference board before handoff.
- Report Android device or native picker checks separately from browser and
  static verification.
