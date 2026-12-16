# Immediate Locking and Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the confirmed immediate locking and recovery behavior without changing provider ownership or existing vault compatibility.

**Architecture:** Native lifecycle protection hides media before JS cleanup. Biometric-gated key access remains separate from upload credentials; a versioned optional recovery envelope wraps the same vault key.

**Tech Stack:** React Native 0.81.4, TypeScript, Kotlin Android, existing AES-GCM and Jest; WorkManager for background tasks.

**Spec:** [Confirmed product design](../specs/2026-09-15-confirmed-product-behavior-design.md), with [provider contract](../specs/2026-09-15-provider-auth-and-backup-design.md).

## Global Constraints

- User-facing name is HushVault. Preserve `com.hushvault`.
- No implementation, dependency installation, builds, tests or phone interaction during planning.
- Preserve unrelated staged, unstaged and untracked work.
- No em dash in documentation or app copy.
- Keep password unlock and persistent, explicitly enrolled biometric unlock with vault-password fallback.
- Automatically back up photos in the background; videos require explicit selection.
- Use Wi-Fi by default for all network backups, including manual video jobs; mobile data requires opt-in.
- Keep remote copies after local deletion and provider switching.
- Never provide a background worker the plaintext vault key or password.
- Unverified providers are disabled with a visible Coming soon tag.

---

## File ownership and execution

Read the full spec before starting. File responsibilities and exact interfaces are below. Integrator owns shared App.tsx, native registration, VaultRepository, crypto schema and dependency files; subagents submit scoped changes for those files rather than racing one another. New files are proposed, not already implemented. Preserve the current working tree including untracked files; never bulk stage.

These tasks are later execution work. Test commands are instructions, not checks run while writing this plan. Provider plan contracts precede these tasks. Each numbered test/code/review action is a small checkpoint; decompose native implementation by the named behaviors rather than treating an entire workstream as one opaque assignment.

### Task 1: Immediate lifecycle lock and capture protection

**Files:** Modify `android/app/src/main/java/com/hushvault/MainActivity.kt`, `android/app/src/main/AndroidManifest.xml`, `App.tsx`, `src/domain/lockPreferences.ts`, `src/screens/SettingsScreen.tsx`; create `src/domain/lockGeneration.ts`, `__tests__/immediate-lock.test.ts`.

**Interfaces:** Export createLockGeneration():{lock():number;beginUnlock():number;canAccept(generation:number,foreground:boolean):boolean}. Native lifecycle exposes a synchronous opaque privacy cover and a lock event. Integrator coordinates native events and JS session disposal.

- [ ] **Step 1: Add the focused regression test in **tests**/immediate-lock.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('late fingerprint completion cannot undo a newer lock', () => {
  const gate = createLockGeneration();
  const attempt = gate.beginUnlock();
  gate.lock();
  expect(gate.canAccept(attempt, true)).toBe(false);
  const retry = gate.beginUnlock();
  expect(gate.canAccept(retry, false)).toBe(false);
  expect(gate.canAccept(retry, true)).toBe(true);
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/immediate-lock.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function createLockGeneration() {
  let generation = 0;
  return {
    lock: () => ++generation,
    beginUnlock: () => generation,
    canAccept: (value: number, foreground: boolean) =>
      foreground && value === generation,
  };
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Retain FLAG_SECURE from current MainActivity. Native onPause covers content and stops player immediately; JS AppState/blur disposes session, previews and key references. Screen-off locks; remove delayed timeout setting and migrate preferences. Track biometric prompts explicitly so native prompt callbacks settle safely behind the cover, with stale results rejected. OAuth/picker switches still lock, resume only nonsecret transactions. Cover all fullscreen windows, disable playback capture in supported manifest/API paths and disable PiP/background audio. Test stock screenshot, screen recording with audio and recents using disposable media; capture prevention is not absolute against modified OS/external cameras.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/immediate-lock.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: immediate lifecycle lock and capture protection"` only after review and verification.

### Task 2: Persistent biometrics with vault-password fallback

**Files:** Modify `src/platform/biometrics.ts`, `src/domain/vaultSession.ts`, `App.tsx`; create `__tests__/biometric-policy.test.ts`.

**Interfaces:** Retain enableBiometricUnlock(vaultKey:Uint8Array):Promise<void>, unlockWithBiometrics():Promise<Uint8Array>, disableBiometricUnlock():Promise<void>. Add classifyBiometricFailure(code:string):'password'|'cancelled' to the native platform module.

- [ ] **Step 1: Add the focused regression test in **tests**/biometric-policy.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('unavailable and invalidated biometrics offer vault password', () => {
  expect(classifyBiometricFailure('unavailable')).toBe('password');
  expect(classifyBiometricFailure('key-invalidated')).toBe('password');
  expect(classifyBiometricFailure('user-cancel')).toBe('cancelled');
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/biometric-policy.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function classifyBiometricFailure(
  code: string,
): 'password' | 'cancelled' {
  return code === 'user-cancel' ? 'cancelled' : 'password';
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Replace BIOMETRY_ANY_OR_DEVICE_PASSCODE with the pinned Keychain version's authenticated biometric-only policy, verified against Android Keystore support. Prefer strong biometric and enrollment invalidation where supported; no plaintext or unauthenticated fallback key storage. Enrollment remains explicit, initially after vault password authentication. Preserve across app restarts. Device PIN enforced by Android is distinct from app unlock fallback. Handle missing hardware, lockout, new enrollment and removed biometric with password path; re-enroll only after authenticated vault access. Test that worker never calls biometric API. Never prompt-loop on resume.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/biometric-policy.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: persistent biometrics with vault-password fallback"` only after review and verification.

### Task 3: Optional recovery envelope and recovery flow

**Files:** Create `src/crypto/recovery.ts`, `src/screens/RecoveryKeyScreen.tsx`, `__tests__/recovery-key.test.ts`; modify `src/platform/secureConfig.ts`, `src/backup/format.ts`, `src/navigation/types.ts`, `App.tsx`.

**Interfaces:** Export RecoveryEnvelope={version:1;keyId:string;wrappedVaultKey:EncryptedEnvelope}. Export createRecovery(vaultKey:Uint8Array):Promise<{secret:Uint8Array;envelope:RecoveryEnvelope}>, unlockRecovery(secret:Uint8Array,envelope:RecoveryEnvelope):Promise<Uint8Array>. UI encodes 32-byte secret with base64url and checksum; keyId is digest of secret, never secret itself.

- [ ] **Step 1: Add the focused regression test in **tests**/recovery-key.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('recovery uses a distinct key and rejects a wrong secret', async () => {
  const key = new Uint8Array(32).fill(7);
  const recovery = await createRecovery(key);
  expect(await unlockRecovery(recovery.secret, recovery.envelope)).toEqual(key);
  await expect(
    unlockRecovery(new Uint8Array(32), recovery.envelope),
  ).rejects.toThrow();
  expect(JSON.stringify(recovery.envelope)).not.toContain('secret');
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/recovery-key.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
import {
  encryptBytes,
  decryptBytes,
  digestBytes,
  EncryptedEnvelope,
} from './vault';
import { secureRandomBytes } from './random';
export async function createRecovery(vaultKey: Uint8Array) {
  const secret = secureRandomBytes(32);
  return {
    secret,
    envelope: {
      version: 1 as const,
      keyId: digestBytes(secret),
      wrappedVaultKey: await encryptBytes(
        vaultKey,
        secret,
        'hushvault-recovery-v1',
      ),
    },
  };
}
export async function unlockRecovery(
  secret: Uint8Array,
  envelope: RecoveryEnvelope,
) {
  if (secret.length !== 32 || envelope.version !== 1)
    throw new Error('Invalid recovery key');
  return decryptBytes(
    envelope.wrappedVaultKey,
    secret,
    'hushvault-recovery-v1',
  );
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Use existing crypto imports and preserve old associated data. Define display checksum as first eight hexadecimal characters of digestBytes(secret); validate length and checksum before unlock. Show once with save/confirmation, no automatic clipboard/logging. Test malformed encoding, tampered envelope and cancellation. Wrap existing vault key under new password after recovery, do not generate a different vault key. Persist recovery sidecar atomically and add optional envelope to snapshots. Enablement needs encrypted metadata checkpoint for existing destination objects; unavailable historical providers show recovery coverage warning. Explain old snapshots retain old key/password access after rotation. Re-enroll biometrics per device. No app code changes during planning.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/recovery-key.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: optional recovery envelope and recovery flow"` only after review and verification.

## Workstream acceptance

- [ ] Run relevant existing vault, provider and UI regression tests plus the task tests. Record baseline failures honestly.
- [ ] Record actual Android device/OS, build variant, revision, fixtures and results in `docs/providers/acceptance.md`. Background, biometric, capture and playback behavior cannot be certified by web preview.
- [ ] UI states use the supplied logo/theme, keyboard-safe layouts, 48dp targets and text scaling 1.0/1.3/2.0. Check 320x568, 360x800, 390x844, 600x960, 844x390 and 1280x900.
- [ ] Do not disable FLAG_SECURE for production screenshots. Use a separate synthetic UI harness for visual evidence; verify blocking on the real build and record observations without attempting to bypass protection.
- [ ] Independent security/behavior review before integration. No external provider deletion, production deployment or real vault reset is authorized by this document.

## Self-review

This workstream maps to the corresponding sections of the confirmed design. Source API/version pinning remains an execution gate. Example kernels are not represented as complete native integrations; the native, UI and failure acceptance requirements remain mandatory. No implementation or tests were performed during planning.
