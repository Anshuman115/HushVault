# HushVault UI Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the React Native Android and browser presentation as the HushVault light and dark mobile design shown in the supplied reference board.

**Architecture:** Keep the existing domain, repository, crypto, platform, and storage interfaces. Replace the Night Archive screen styling with shared HushVault tokens and reusable brand, header, card, row, media tile, and bottom-tab primitives. Keep Android and web detail playback adapters separate while sharing layout contracts.

**Tech Stack:** React Native 0.81.4, React Native Web, TypeScript, React Navigation, local PNG logo asset, existing Jest and browser smoke tests.

**Spec:** `docs/superpowers/specs/2026-09-12-hushvault-ui-revamp-design.md`

## Global Constraints

- Brand name is HushVault in visible UI strings, app metadata, and documentation touched by this work.
- Use `/Users/anshumantripathy/Downloads/ChatGPT Image Sep 12, 2026, 08_21_19 PM.png` as the canonical logo source.
- Preserve encrypted media storage, password unlock, biometric fallback, locking, import validation, duplicate detection, deletion, and provider sync behavior.
- Do not invent user media or metrics in production UI.
- Keep destructive actions confirmed and explain that flash-storage deletion cannot be guaranteed.
- Keep Android and browser platform differences explicit.
- Do not use em dash characters in changed text or documentation.

### Task 1: HushVault assets, tokens, and shared primitives

**Files:**

- Create: `assets/hushvault-logo.png`
- Modify: `src/theme.ts`
- Create: `src/components/BrandMark.tsx`
- Create: `src/components/AppHeader.tsx`
- Create: `src/components/SurfaceCard.tsx`
- Create: `src/components/PrivacyFact.tsx`
- Create: `src/components/SettingRow.tsx`
- Create: `src/components/PillTabs.tsx`
- Test: `__tests__/hushvault-design.test.ts`

**Interfaces:**

- `BrandMark` accepts `size?: 'compact' | 'standard' | 'large'` and `tone?: 'light' | 'dark'`.
- `AppHeader` accepts `title`, optional `onBack`, optional `onSettings`, and optional `onLock`.
- `SurfaceCard` accepts children and optional `tone?: 'light' | 'dark' | 'plain'`.
- `PrivacyFact` accepts `icon`, `label`, and optional `detail`.
- `SettingRow` accepts `title`, `detail`, optional `value`, optional `onPress`, and optional `control`.
- `PillTabs` accepts an array of `{ key: string; label: string }`, the selected key, and `onChange`.

- [ ] Step 1: Add a failing test that imports the shared design primitives and asserts the HushVault theme exposes forest, ivory, sage, and green brand tokens and the logo asset exists.
- [ ] Step 2: Run `npm test -- --runInBand __tests__/hushvault-design.test.ts` and confirm it fails because the new primitives or asset are missing.
- [ ] Step 3: Copy the supplied transparent logo to `assets/hushvault-logo.png`, replace the theme tokens with the HushVault palette and typography, and implement the six shared primitives with accessible names and 48dp targets.
- [ ] Step 4: Run the focused test and confirm it passes.
- [ ] Step 5: Run `npx prettier --write src/theme.ts src/components/BrandMark.tsx src/components/AppHeader.tsx src/components/SurfaceCard.tsx src/components/PrivacyFact.tsx src/components/SettingRow.tsx src/components/PillTabs.tsx __tests__/hushvault-design.test.ts`.

### Task 2: App identity, welcome, create, unlock, and locked states

**Files:**

- Modify: `App.tsx`
- Modify: `app.json`
- Modify: `android/app/src/main/res/values/strings.xml`
- Modify: `src/screens/WelcomeScreen.tsx`
- Create: `src/screens/LockedScreen.tsx`
- Modify: `__tests__/App.test.tsx`

**Interfaces:**

- `LockedScreen` accepts `onUnlock`, `onBiometric`, and `biometricAvailable`.
- `App` keeps the current `VaultSession | null` lifecycle and routes locked sessions back to the existing welcome unlock behavior.

- [ ] Step 1: Add failing UI assertions for visible HushVault branding, Get Started/Create Vault/Unlock copy, and the locked state action.
- [ ] Step 2: Run the focused app test and confirm the old Night Archive UI fails the new assertions.
- [ ] Step 3: Implement the reference-matched welcome, create-vault, unlock, and locked layouts. Keep password validation and biometric error handling. Update Android app label and browser-visible brand strings.
- [ ] Step 4: Run the focused app test and confirm it passes.
- [ ] Step 5: Run `npm run typecheck` and `npm run lint`.

### Task 3: Vault, import, media detail, and navigation shell

**Files:**

- Modify: `src/screens/VaultScreen.tsx`
- Modify: `src/screens/MediaDetailScreen.tsx`
- Modify: `src/screens/MediaDetailScreen.web.tsx`
- Modify: `src/screens/EmptyState.tsx`
- Modify: `src/components/VaultCard.tsx`
- Modify: `src/platform/WebVaultApp.tsx`
- Modify: `src/navigation/types.ts`
- Test: `__tests__/hushvault-vault-ui.test.tsx`

**Interfaces:**

- `VaultScreen` continues to receive the existing session and callbacks. Filtering remains local over `VaultItem[]`.
- Detail screens continue to use `route.params.id` and repository reads.

- [ ] Step 1: Add failing tests for Photos/Videos/All filtering, HushVault header actions, empty-state import, and media detail metadata.
- [ ] Step 2: Run `npm test -- --runInBand __tests__/hushvault-vault-ui.test.tsx` and confirm the tests fail against the current Night Archive controls.
- [ ] Step 3: Implement the light vault grid, media tiles, import entry state, reference-matched detail viewer, bottom tabs, and responsive web navigation. Use real repository items only. Preserve Android temporary plaintext cleanup and browser Blob URL cleanup.
- [ ] Step 4: Run the focused test and confirm it passes.
- [ ] Step 5: Run the existing repository, sync, import, and lock tests.

### Task 4: Settings, cloud backup, provider setup, and feedback states

**Files:**

- Modify: `src/screens/SettingsScreen.tsx`
- Modify: `src/screens/ProviderSetupScreen.tsx`
- Modify: `src/components/Note.tsx`
- Modify: `src/components/Button.tsx`
- Modify: `__tests__/hushvault-settings-ui.test.tsx`

**Interfaces:**

- Existing provider configuration types and `syncAllItems` behavior remain unchanged.
- Settings continues to call `enableBiometricUnlock`, `disableBiometricUnlock`, `onTimeoutChange`, and provider setup navigation.

- [ ] Step 1: Add failing tests for grouped Settings rows, provider list labels, biometric toggle, lock-timeout action, and sync feedback copy.
- [ ] Step 2: Run the focused test and confirm the tests fail against the current screen structure.
- [ ] Step 3: Implement the light settings and cloud-backup screens from the reference, reusable row states, accessible toggles, app-owned confirmation/error surfaces, and responsive layouts. Keep credential fields masked and provider limits honest.
- [ ] Step 4: Run the focused test and confirm it passes.
- [ ] Step 5: Run typecheck, lint, and the connector/provider tests.

### Task 5: Branding sweep and verification

**Files:**

- Modify: `README.md`
- Modify: `PRODUCT.md`
- Modify: `docs/INDEX.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/SECURITY.md`
- Modify: `tests/web-browser-smoke.mjs`
- Modify: `tests/guide-smoke.mjs`
- Modify: `tests/guide-browser-smoke.mjs`
- Create: `design-qa.md`

- [ ] Step 1: Add a failing brand scan assertion that no user-facing source string contains the old app name where HushVault is required.
- [ ] Step 2: Run the scan and confirm it identifies the remaining old brand strings.
- [ ] Step 3: Update only product-facing names and references, keep historical filenames and crypto identifiers unchanged where changing them would break stored data, and update browser smoke selectors.
- [ ] Step 4: Run `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run web:build`, `npm run web:smoke`, `npm run scan:secrets`, and `npm run scan:em-dash`.
- [ ] Step 5: Run the frontend design static audit, capture the browser app at narrow and wide viewports, compare the reference screens, and write `design-qa.md` with `final result: passed` or an explicit blocker.
- [ ] Step 6: Review `git diff`, verify no unrelated files were changed, and report Android device validation separately because native device tooling may not be available.
