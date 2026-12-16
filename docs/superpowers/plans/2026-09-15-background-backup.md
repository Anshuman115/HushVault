# Background Backup and Historical Restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the confirmed background backup and historical restore behavior without changing provider ownership or existing vault compatibility.

**Architecture:** A native durable queue uploads immutable encrypted batches prepared while unlocked. Destination epochs route new revisions without moving old backups; staged restore can combine historical sources.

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

### Task 1: Route revisions and explicit video selections

**Files:** Create `src/backup/policy.ts`, `src/backup/contracts.ts`, `__tests__/backup-policy.test.ts`; modify `src/repositories/VaultRepository.ts` to emit committed revision events.

**Interfaces:** Export RevisionEvent = {sequence:number; itemId:string; revisionId:string; kind:'photo'|'video'; reason:'import'|'edit'} and DestinationEpoch = {connectionId:string; startsAfter:number}. Export routeRevision(event:RevisionEvent, epoch:DestinationEpoch, selected:boolean):string|null.

- [ ] **Step 1: Add the focused regression test in **tests**/backup-policy.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
import { routeRevision } from '../src/backup/policy';
test('switch never sweeps old photos or automatic videos', () => {
  const epoch = { connectionId: 'new', startsAfter: 10 };
  const e = {
    sequence: 9,
    itemId: 'i',
    revisionId: 'r',
    kind: 'photo' as const,
    reason: 'import' as const,
  };
  expect(routeRevision(e, epoch, false)).toBeNull();
  expect(routeRevision({ ...e, sequence: 11 }, epoch, false)).toBe('new');
  expect(
    routeRevision({ ...e, sequence: 11, kind: 'video' }, epoch, false),
  ).toBeNull();
  expect(routeRevision({ ...e, kind: 'video' }, epoch, true)).toBe('new');
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/backup-policy.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function routeRevision(
  event: RevisionEvent,
  epoch: DestinationEpoch,
  selected: boolean,
): string | null {
  if (event.kind === 'video') return selected ? epoch.connectionId : null;
  return event.sequence > epoch.startsAfter ? epoch.connectionId : null;
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Persist monotonic sequence and destination change in one transaction. First connection uses sequence zero for existing photo inventory. Deduplicate jobs by connection/item/revision; manual video selection snapshots exact revision IDs. Add boundary equality, photo edit, video edit, repeated selection and switch failure tests. Freeze old queued commits on successful switch; display paused old pending count.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/backup-policy.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: route revisions and explicit video selections"` only after review and verification.

### Task 2: Native queue and ciphertext-only worker

**Files:** Create `android/app/src/main/java/com/hushvault/backup/BackupWorker.kt`, `BackupQueue.kt`, `BackupScheduler.kt`, `BackupTransport.kt` in that directory; create `src/platform/backupQueue.ts`, `src/backup/prepareBatch.ts`, `__tests__/backup-batch.test.ts`; integrator modifies Android Gradle/Manifest and provider native facades.

**Interfaces:** Export PreparedBatch = {id:string; connectionId:string; generation:number; blobs:{key:string;uri:string;length:number;ciphertextDigest:string}[]; snapshot:{key:string;uri:string;length:number;ciphertextDigest:string}}. Native queue methods enqueue(batch):Promise<void>, cancel(connectionId):Promise<void>, status():Promise<{id:string;state:string}[]>. Native BackupTransport provides suspend put(key:String,file:File), acquireNonInteractive(connectionId:String) and cancel().

- [ ] **Step 1: Add the focused regression test in **tests**/backup-batch.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('queue payload never requires an unlocked session', () => {
  const batch = {
    id: 'b',
    connectionId: 'c',
    generation: 1,
    blobs: [],
    snapshot: {
      key: 'snapshots/s',
      uri: 'file:///private/s',
      length: 1,
      ciphertextDigest: 'abc',
    },
  };
  const allowed = ['id', 'connectionId', 'generation', 'blobs', 'snapshot'];
  expect(Object.keys(batch).sort()).toEqual(allowed.sort());
  expect(JSON.stringify(batch)).not.toMatch(/password|vaultKey|refreshToken/);
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/backup-batch.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```kotlin
val constraints = Constraints.Builder()
    .setRequiredNetworkType(if (allowMobileData) NetworkType.CONNECTED else NetworkType.UNMETERED)
    .build()
val work = OneTimeWorkRequestBuilder<BackupWorker>()
    .setConstraints(constraints)
    .setInputData(workDataOf("connectionId" to connectionId))
    .build()
WorkManager.getInstance(context).enqueueUniqueWork("backup-$connectionId", ExistingWorkPolicy.KEEP, work)
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Use transactional native SQLite queue with leases/generation checks and atomic snapshot commit guard. Verify actual Wi-Fi transport in addition to WorkManager network constraint; pause on network change. Context, connectionId and allowMobileData come from scheduler arguments. WorkManager input contains IDs, not tokens. Native provider facades must implement silent acquisition and file upload for every enabled transport; JS-only adapters cannot certify background support. Stage immutable destination-specific encrypted manifests while unlocked; worker verifies digests and pins files, uploads objects then snapshot, retries transient errors with bounded backoff and pauses consent-required. Append Kotlin worker tests for process death, lease expiry, switch fence, reboot, Wi-Fi loss, cancellation and duplicate work. No headless JS assumption. Large jobs use documented foreground/notification requirements and quotas from pinned target SDK.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/backup-batch.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: native queue and ciphertext-only worker"` only after review and verification.

### Task 3: Restore destination subsets without overwriting a live vault

**Files:** Create `src/backup/restoreSession.ts`, `src/backup/destinationHistory.ts`, `__tests__/restore-session.test.ts`; modify `src/backup/format.ts`, `src/backup/restoreSnapshot.ts`, `src/screens/RestoreScreen.tsx` from base plan.

**Interfaces:** Export RestoredRevision={vaultId:string;itemId:string;revisionId:string;digest:string;sourceId:string}. Export mergeRevisions(existing:RestoredRevision[], incoming:RestoredRevision[]):RestoredRevision[]. RestoreSession stages sources through addSource(connection:Connection):Promise<void>, commit(acceptPartial:boolean):Promise<void>, cancel():Promise<void>; no live vault activation until commit.

- [ ] **Step 1: Add the focused regression test in **tests**/restore-session.test.ts.** Import the named function from its production file and use the existing Jest setup. The example is the first assertion; the additional acceptance cases below must each have a separate test.

```ts
test('same revision deduplicates and edited versions survive', () => {
  const a = {
    vaultId: 'v',
    itemId: 'i',
    revisionId: 'r1',
    digest: 'd1',
    sourceId: 'old',
  };
  expect(mergeRevisions([a], [{ ...a, sourceId: 'new' }])).toHaveLength(1);
  expect(
    mergeRevisions([a], [{ ...a, revisionId: 'r2', digest: 'd2' }]),
  ).toHaveLength(2);
  expect(() => mergeRevisions([a], [{ ...a, digest: 'other' }])).toThrow(
    'corrupt',
  );
});
```

- [ ] **Step 2: Run `npm test -- --runTestsByPath __tests__/restore-session.test.ts`.** Expect failure on the missing behavior. Establish compiling types before interpreting unrelated errors as a valid red test.

- [ ] **Step 3: Add the typed contract and first implementation kernel.** Imports/types come from this task's interface and the base provider contract.

```ts
export function mergeRevisions(
  existing: RestoredRevision[],
  incoming: RestoredRevision[],
): RestoredRevision[] {
  const result = new Map<string, RestoredRevision>();
  for (const item of [...existing, ...incoming]) {
    const key = JSON.stringify([item.vaultId, item.itemId, item.revisionId]);
    const prior = result.get(key);
    if (prior && prior.digest !== item.digest) throw new Error('corrupt');
    if (!prior) result.set(key, item);
  }
  return [...result.values()];
}
```

- [ ] **Step 4: Complete integration one acceptance case at a time.** Authenticate source vault key lineage before merge; never trust asserted vaultId alone. Each remote snapshot has only its destination's objects and preserves historical local deletions. Keep encrypted provider history without credentials. Reconnect old accounts without changing upload target. Missing source requires explicit partial-restoration choice; preserve differing revisions rather than guessing newest across devices. Commit only into empty target; cancel removes staging. Test wrong key, missing source, incomplete snapshot, original active connection untouched and existing vault refusal.

- [ ] **Step 5: Re-run `npm test -- --runTestsByPath __tests__/restore-session.test.ts` and `npm run typecheck`.** Expected PASS. Add the described native/integration cases before claiming the whole task passes; a pure helper test is not proof of end-to-end behavior.

- [ ] **Step 6: Review and checkpoint only task-owned changes.** Inspect both unstaged and staged diffs. Stage the explicit task paths/hunks, excluding existing unrelated edits; commit with `git commit -m "feat: restore destination subsets without overwriting a live vault"` only after review and verification.

## Workstream acceptance

- [ ] Run relevant existing vault, provider and UI regression tests plus the task tests. Record baseline failures honestly.
- [ ] Record actual Android device/OS, build variant, revision, fixtures and results in `docs/providers/acceptance.md`. Background, biometric, capture and playback behavior cannot be certified by web preview.
- [ ] UI states use the supplied logo/theme, keyboard-safe layouts, 48dp targets and text scaling 1.0/1.3/2.0. Check 320x568, 360x800, 390x844, 600x960, 844x390 and 1280x900.
- [ ] Do not disable FLAG_SECURE for production screenshots. Use a separate synthetic UI harness for visual evidence; verify blocking on the real build and record observations without attempting to bypass protection.
- [ ] Independent security/behavior review before integration. No external provider deletion, production deployment or real vault reset is authorized by this document.

## Self-review

This workstream maps to the corresponding sections of the confirmed design. Source API/version pinning remains an execution gate. Example kernels are not represented as complete native integrations; the native, UI and failure acceptance requirements remain mandatory. No implementation or tests were performed during planning.
