# Gallery Ordering and Manual Video Backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the confirmed gallery ordering and manual video backup behavior without changing provider ownership or existing vault compatibility.

**Architecture:** Pure gallery ordering operates over encrypted persisted metadata. Video playback remains in the protected app surface and selected revision IDs feed the shared backup policy.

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

### Task 1: All gallery sort modes and stable custom order

**Files:** Create `src/domain/galleryOrder.ts`, `__tests__/gallery-order.test.ts`; modify `src/repositories/manifestRepository.ts`, `src/repositories/VaultRepository.ts`, `src/screens/VaultScreen.tsx`.

**Interfaces:** Export GallerySort='date-asc'|'date-desc'|'name-asc'|'name-desc'|'size-asc'|'size-desc'|'duration-asc'|'duration-desc'|'custom'. Extend VaultItem with optional durationMs and revisionId, manifest with optional customOrder:string[]. Export reorderVisible(order:string[],visibleOrder:string[]):string[]. Sort ties use stable item ID; missing duration last in both directions.

- [ ] **Step 1: Add the focused regression test in **tests**/gallery-order.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('filtered custom order leaves hidden items in place', () => {
  expect(reorderVisible(['p1', 'v1', 'p2', 'v2'], ['v2', 'v1'])).toEqual([
    'p1',
    'v2',
    'p2',
    'v1',
  ]);
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/gallery-order.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function reorderVisible(
  order: string[],
  visibleOrder: string[],
): string[] {
  const visible = new Set(visibleOrder);
  if (
    visible.size !== visibleOrder.length ||
    visibleOrder.some(id => !order.includes(id))
  )
    throw new Error('Invalid order');
  let index = 0;
  return order.map(id => (visible.has(id) ? visibleOrder[index++] : id));
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Reuse All/Photos/Videos tabs. Add bottom sheet with all named sorts and directions. Date means importedAt, not invented capture date. Extract actual duration with native metadata reading; unknown remains unknown. Persist custom order and preferences encrypted, migrate absent values to imported-date default without rewriting content. Add tests for every comparator, missing duration, stable ties, malformed order, empty list and filtered reorder. Support accessible move before/after and drag; filtered operations reorder slots only. Selection stored by item ID, never list index.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/gallery-order.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: all gallery sort modes and stable custom order"` only after review and verification.

### Task 2: Single and multiselect video backup controls

**Files:** Create `src/backup/videoSelection.ts`, `__tests__/video-selection.test.ts`; modify `src/screens/MediaDetailScreen.tsx`, `src/screens/VaultScreen.tsx`, `src/screens/BackupScreen.tsx`, `src/components/ProviderMark.tsx`, `src/providers/catalog.ts`.

**Interfaces:** Export VideoRevision={id:string;revisionId:string;kind:'photo'|'video'} and selectVideoRevisions(items:VideoRevision[],ids:string[]):VideoRevision[]. Submit selected revisions through background policy; selection never authorizes later revisions.

- [ ] **Step 1: Add the focused regression test in **tests**/video-selection.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('selection is video-only and exact revision', () => {
  const items = [
    { id: 'v', revisionId: 'r1', kind: 'video' as const },
    { id: 'p', revisionId: 'r1', kind: 'photo' as const },
  ];
  expect(selectVideoRevisions(items, ['v', 'p', 'v'])).toEqual([items[0]]);
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/video-selection.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function selectVideoRevisions(
  items: VideoRevision[],
  ids: string[],
): VideoRevision[] {
  const selected = new Set(ids);
  return items.filter(item => item.kind === 'video' && selected.has(item.id));
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Detail Back up video, gallery multiselect Back up selected videos, and Backup screen Back up all pending videos. Display count and current destination before enqueue; same Wi-Fi rule. Photos Back up now excludes videos. Edited video becomes pending again; duplicate taps idempotent. Add UI tests for cancel, mixed selection, no provider, Coming soon disabled/tag accessibility, Wi-Fi waiting and source-specific backed-up badge. Show switch warning that old backups remain elsewhere. Preserve verified native provider logos and HushVault theme.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/video-selection.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: single and multiselect video backup controls"` only after review and verification.

### Task 3: Protected reliable video playback and cleanup

**Files:** Create `src/platform/playbackLease.ts`, `__tests__/playback-lease.test.ts`; modify `src/screens/MediaDetailScreen.tsx`, `src/platform/privateFileSystem.ts`, `App.tsx`.

**Interfaces:** Export createPlaybackLease():{invalidate():void;capture():number;isCurrent(token:number):boolean}. Use session lock event from security plan to invalidate lease, stop/release native video and delete private plaintext.

- [ ] **Step 1: Add the focused regression test in **tests**/playback-lease.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('late decrypted video cannot reopen after locking', () => {
  const lease = createPlaybackLease();
  const token = lease.capture();
  lease.invalidate();
  expect(lease.isCurrent(token)).toBe(false);
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/playback-lease.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function createPlaybackLease() {
  let generation = 0;
  return {
    invalidate: () => {
      generation += 1;
    },
    capture: () => generation,
    isCurrent: (token: number) => token === generation,
  };
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Retain react-native-video controls, add observable loading/retry/error states, explicit audio-focus/pause policy and native stop on lifecycle loss. Lease-check after every async decrypt/write before setting URI; delete stale result. Authenticate entire existing object before playback and retain current size cap. Private cache cleanup on unmount, lock, error and startup after crash; hold no public readable media. Rotation updates layout without background unlock or orphaned playback. Test actual MP4 H.264/AAC seek/end/replay plus supported phone HEVC/MOV/WebM, unsupported codec, truncated media, Bluetooth, audio interruption and size limit. Playback tests require real frames/audio observation, not only onLoad. No claim of universal format support or guaranteed flash erasure.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/playback-lease.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: protected reliable video playback and cleanup"` only after review and verification.

## Workstream acceptance

- [ ] Run relevant existing vault, provider and UI regression tests plus the task tests. Record baseline failures honestly.
- [ ] Record actual Android device/OS, build variant, revision, fixtures and results in `docs/providers/acceptance.md`. Background, biometric, capture and playback behavior cannot be certified by web preview.
- [ ] UI states use the supplied logo/theme, keyboard-safe layouts, 48dp targets and text scaling 1.0/1.3/2.0. Check 320x568, 360x800, 390x844, 600x960, 844x390 and 1280x900.
- [ ] Do not disable FLAG_SECURE for production screenshots. Use a separate synthetic UI harness for visual evidence; verify blocking on the real build and record observations without attempting to bypass protection.
- [ ] Independent security/behavior review before integration. No external provider deletion, production deployment or real vault reset is authorized by this document.

## Self-review

This workstream maps to the corresponding sections of the confirmed design. Source API/version pinning remains an execution gate. Example kernels are not represented as complete native integrations; the native, UI and failure acceptance requirements remain mandatory. No implementation or tests were performed during planning.
