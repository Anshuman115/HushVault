# Testing

## Commands

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run scan:secrets
npm run scan:em-dash
```

Kotlin compile check, from `android/`: `./gradlew :app:compileDebugKotlin`.

## What the tests cover

- Screens are rendered with `@testing-library/react-native`; native modules are replaced with `jest.mock` fakes.
- `hushvault-vault-ui.test.tsx` drives import (including duplicates and a cancelled picker), sorting, custom order, opening photos and videos, and delete through the in-memory library fake.
- `vault.test.ts`, `recovery-key.test.ts` and `recovery-key-export.test.ts` cover key wrapping, wrong passwords, tampered envelopes and the recovery key.
- Lock behavior, lock preferences and gallery ordering have their own unit tests.

## Device-only checks

Picker behavior, thumbnails and dates from real files, playback and seeking, Gallery app visibility, biometric enrollment, background lock and screenshot protection need a physical device or emulator.
