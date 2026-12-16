# HushVault All-Provider Authentication and Backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver user-owned, recoverable encrypted backups through 13 named destinations, with native Google account selection and complete connection/restore UI.

**Architecture:** Provider-specific account sessions and file-based transports share transactional connection management and one versioned backup format. Google, Dropbox and Microsoft use supported native SDKs; Box has a separately gated broker. One active destination is the proposed first-release scope, not simultaneous replication.

**Tech Stack:** React Native 0.81.4, TypeScript, Kotlin Android, existing vault cryptography, Jest/Testing Library; conditional Node TypeScript Box service.

**Spec:** [Design and UI contract](../specs/2026-09-15-provider-auth-and-backup-design.md).
**Research:** [Official-source findings and credential guide](../specs/2026-09-15-provider-auth-research.md).

## Global Constraints

- User-facing name is HushVault. Preserve `com.hushvault` application ID during this project.
- No em dash in new documentation or app copy.
- Retain existing vault cryptography and associated-data strings; migrations require compatibility tests.
- No developer client secrets in Android, web bundles, source history or logs.
- Do not put OAuth refresh tokens or manual storage secrets in browser localStorage.
- Preserve existing staged, unstaged and untracked work; no bulk commit or cleanup.
- Native dialogs remain platform-controlled. Do not draw a fake Google account list.
- Release provider availability requires a real account upload, download and restore pass.
- No builds, tests, package installs, device interactions or application changes during this planning turn.

## Execution boundary

### Confirmed revision and companion plans

Read [confirmed product behavior](../specs/2026-09-15-confirmed-product-behavior-design.md) first. It supersedes conflicting assumptions below. The user approved one active provider, new/edited-media-only routing after switching, automatic Wi-Fi photo backup, manual video backup, historical-source restore, recovery key, persistent biometrics, immediate locking and Coming soon tags.

Execute these companion workstreams with this base plan:

- [Background backup and historical restore](2026-09-15-background-backup.md): replaces Task 9's whole-vault snapshot assumptions with destination subsets and staged multi-source restore; extends Task 2 with atomic switch epochs and native worker fencing.
- [Security and recovery](2026-09-15-security-recovery.md): adds recovery envelope, immediate native privacy protection and biometric-only vault-key access.
- [Gallery and video](2026-09-15-gallery-video.md): extends Task 11 with ordering, manual video controls, protected playback and disabled Coming soon providers.

Integration order: base SDK/contracts tasks, routing and security contracts, provider adapters plus native background facades, destination snapshot/restore and recovery, then gallery/backup UI and full device acceptance. A JS-only transport is not background-complete. The integrator owns shared App.tsx, native registration and repository/schema files across all plans.

Acceptance corrections: password OR confirmed recovery key can restore; initial restore can add multiple historical sources to one empty staging vault before atomic activation. Do not sweep old unchanged media when changing provider. Do not upload videos without explicit revision selection. Use synthetic harness screenshots for layout evidence, not disabled production capture protection. All prior acceptance checks still apply where consistent.

This is a planning artifact, not implementation or a claim of successful cloud integration. Commands below are for the later execution phase. Do not deploy the Box service without separate owner direction. Do not uninstall or overwrite the user's vault for testing. User enters account passwords and consent personally.

The work is divided into independently reviewable provider workstreams below; recovery and UI are separate integration workstreams. Give each cheaper subagent its task, both specs, shared contracts, and the relevant current source. Keep SDK selection, shared registries, dependencies, native package/activity registration and navigation under one integrator. Workers must not silently change shared interfaces.

Existing changes include staged, unstaged and untracked implementation. Before execution, inventory them and preserve a complete agreed baseline, including untracked files. A clean worktree from HEAD alone may omit required work. Never use `git add .`; inspect each task diff and stage only its hunks. Commit only reviewed, verified task-owned changes.

### Dependency order

| Wave | Tasks                | Review gate                                |
| ---- | -------------------- | ------------------------------------------ |
| 0    | 1                    | Official SDK and registration evidence     |
| 1    | 2                    | Stable connection/storage contracts        |
| 2    | 3, 4, 5, 6, 7, 8, 10 | Independent provider transport/auth checks |
| 3    | 9                    | Recoverable snapshots and safe restoration |
| 4    | 11                   | Integrated flows and responsive states     |
| 5    | Acceptance below     | Per-provider physical-device evidence      |

Box can remain disabled without blocking release of verified providers. Missing provider credentials block that provider's hosted acceptance, not all local work. Future pCloud/MEGA/Proton/iCloud candidates remain research-gated as stated in the research packet.

### Test authoring conventions

Code blocks below are focused contract kernels, not complete SDK wrappers. Imports come from each task's named files; define fixtures in the named test file, with no production secrets. Use `AbortController().signal`, jest.fn transport/native doubles, and complete typed Connection records. For example:

```ts
const signal = new AbortController().signal;
const existing: Connection = {
  version: 2,
  id: 'old',
  provider: 'google-drive',
  accountId: 'A',
  accountLabel: 'Test A',
  credentialRef: 'secure-old',
  destinationId: 'folder-old',
};
const candidate: Connection = {
  ...existing,
  id: 'new',
  credentialRef: 'secure-new',
};
```

For each task, establish compiling interfaces first; the red run must expose the specified missing behavior, not only an unrelated compiler error. Expand each listed scenario into an assertion before implementing that behavior. SDK-specific API names must come from Task 1 evidence rather than guessed method names.

---

### Task 1: Freeze SDK and registration evidence

**Files:** Create `docs/providers/sdk-evidence.md` and `docs/providers/developer-setup.md`.

**Interfaces:** Produces the exact dependency coordinates, versions, licenses, callback declarations and public registration values used by Tasks 3-5 and 10.

- [ ] **Step 1: Establish the failing acceptance tests.** For each SDK row require official release URL, supported minSdk/Kotlin/Gradle, artifact version, license, callback API and account identity API. Reject a row based only on a blog or an unpinned latest version.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(requiredEvidence.every(field => Boolean(sdkEvidence[field]))).toBe(true);
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** Review the evidence table against official sources; this task has no app test command.

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Read this repository's Gradle files and official SDK release sources. Record compatibility before changing dependencies. Collect Android package and debug/release signing fingerprints when execution is authorized. Follow the research document's console steps for Google, Dropbox and Microsoft. Mark absent client IDs as blocked registration, not working integrations. Do not collect client secrets in the document.

Contract kernel:

```ts
const requiredEvidence = [
  'version',
  'officialReleaseUrl',
  'license',
  'minSdk',
  'callback',
  'accountIdentityApi',
];
for (const field of requiredEvidence) {
  if (!sdkEvidence[field]) throw new Error(`Missing SDK evidence: ${field}`);
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** Review the evidence table against official sources; this task has no app test command. Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: freeze sdk and registration evidence"`. Do not include unrelated staged work.

**Acceptance:** Google's supported account chooser and result account identity API are documented. Dropbox callback matches the chosen SDK. Microsoft signing hash is distinguished from Google SHA-1. No secrets are recorded.

### Task 2: Connection contracts, migration and transactional switching

**Files:** Create `src/providers/contracts.ts`, `src/providers/connectionManager.ts`, `src/providers/connectionStore.ts`, `src/providers/connectionStore.web.ts`, `__tests__/connection-manager.test.ts`. Modify `src/storage/providerRuntime.ts`, `src/platform/providerConfig.ts`, `src/platform/providerConfig.web.ts`.

**Interfaces:** Copy ProviderId, Connection, AccountSession, BackupStore and ConnectResult exactly from the design. Export `createConnectionManager(deps: ConnectionDependencies)` returning `switchConnection(candidate: ConnectResult, signal: AbortSignal): Promise<ConnectResult>` and `disconnect(): Promise<void>`. Dependencies: `verify(connection, signal): Promise<void>`, `read(): Promise<Connection|null>`, `write(connection|null): Promise<void>`, `cleanupCandidate(connection): Promise<void>`, `disconnectSession(connection): Promise<void>`, all connection arguments typed Connection.

- [ ] **Step 1: Establish the failing acceptance tests.** Use a valid existing Connection fixture and candidate with a different id/credentialRef. Make verify reject with network error; assert persisted old Connection remains unchanged and cleanupCandidate is called only for the new reference. Add cancelled result, failed write, disconnect-during-verification and competing switch tests.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
await expect(
  manager.switchConnection(
    { kind: 'connected', connection: candidate },
    signal,
  ),
).rejects.toThrow();
expect(await deps.read()).toEqual(existing);
expect(deps.cleanupCandidate).toHaveBeenCalledWith(candidate);
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/connection-manager.test.ts **tests**/provider-runtime.test.ts **tests**/provider-config.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Serialize commits/disconnect through one queue, capture generation before verification, and reject stale completions inside the serialized commit. Stage credentials separately. Persist candidate only after verification. Never revoke old provider grants during candidate cleanup. Single-flight renewal is keyed by connection ID. Network/429 preserve credentials; revocation returns consent-required. Migrate native old config only after validating provider/account and secure reference persistence; keep legacy copy until successful migration. Web preview uses session-only memory and clears old localStorage secrets with explicit reconnect notice.

Contract kernel:

```ts
let generation = 0;
let queue = Promise.resolve();
function serialize<T>(action: () => Promise<T>): Promise<T> {
  const next = queue.then(action, action);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
// Every switch captures ++generation before verify. Disconnect increments it too.
// Inside serialize: reject aborted or stale generations before deps.write(candidate).
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/connection-manager.test.ts **tests**/provider-runtime.test.ts **tests**/provider-config.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: connection contracts, migration and transactional switching"`. Do not include unrelated staged work.

**Acceptance:** No cancelled or stale native callback replaces an active account. Retrying temporary errors never destroys credentials. No browser refresh token survives page closure.

### Task 3: Google native account selection and Drive destination

**Files:** Create `android/app/src/main/java/com/hushvault/providers/GoogleDriveAuthModule.kt`, `src/providers/googleSession.ts`, `__tests__/google-session.test.ts`. Modify Google branches in `src/auth/providerAuth.ts` and `src/storage/connectors.ts`. Integrator modifies Gradle, MainApplication and native package registration.

**Interfaces:** Export `createGoogleSession(native: NativeGoogleSession): AccountSession`. NativeGoogleSession provides `connect(): Promise<NativeGoogleAccess>`, `acquire(accountId: string, interactive: boolean): Promise<NativeGoogleAccess>`, `disconnect(accountId: string): Promise<void>`, `cancel(): Promise<void>`. NativeGoogleAccess is `{accountId: string; accountLabel: string; accessToken: string; grantedScopes: string[]; expiresAt?: number}`. Identity must be from the SDK, not token decoding or guessed email.

- [ ] **Step 1: Establish the failing acceptance tests.** Fake acquire returning account B for a saved account A; assert account-mismatch and no Drive request. Fake cancellation and assert ConnectResult cancelled. Assert required drive.file scope is granted before candidate creation.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(() =>
  checkedGoogleAccess(savedA, { ...nativeResult, accountId: 'B' }),
).toThrow('account-mismatch');
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/google-session.test.ts **tests**/google-drive-storage.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Use Identity.getAuthorizationClient and AuthorizationRequest with drive.file. Use the selected SDK's SELECT_ACCOUNT prompt for explicit connect/change account and setAccount for reacquisition. Launch required pending-intent resolution through activity result handling; settle promises once on success/cancel/error and invalidate on activity destruction. Missing Play services returns unsupported. SDK reacquires access; do not invent a refresh-token field. Resolve/create the HushVault folder using Drive IDs under the selected account, then stage a Connection. Handle pagination and duplicate folder matches deterministically by a persisted destination ID.

Contract kernel:

```ts
const scope = 'https://www.googleapis.com/auth/drive.file';
function checkedGoogleAccess(
  saved: Connection,
  result: NativeGoogleAccess,
): Access {
  if (result.accountId !== saved.accountId) throw new Error('account-mismatch');
  if (!result.grantedScopes.includes(scope))
    throw new Error('consent-required');
  return {
    token: result.accessToken,
    accountId: result.accountId,
    expiresAt: result.expiresAt,
  };
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/google-session.test.ts **tests**/google-drive-storage.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: google native account selection and drive destination"`. Do not include unrelated staged work.

**Acceptance:** Real phone: zero/one/multiple accounts, cancellation, denied consent, reconnect, removed account, offline reacquisition, signed-release fingerprint. Screenshot the native chooser with account details redacted. Google login never unlocks the vault password.

### Task 4: Dropbox SDK PKCE and App Folder

**Files:** Create `android/app/src/main/java/com/hushvault/providers/DropboxAuthModule.kt`, `src/providers/dropboxSession.ts`, `__tests__/dropbox-session.test.ts`. Modify Dropbox branches in `src/auth/providerAuth.ts` and `src/storage/connectors.ts`.

**Interfaces:** Export `createDropboxSession(native: NativeDropboxSession): AccountSession`; native provides connect/acquire/disconnect/cancel with the same shapes as NativeGoogleSession, replacing the result type with NativeDropboxAccess containing accountId/accountLabel/accessToken/expiresAt. Export `dropboxPath(key: string): string`.

- [ ] **Step 1: Establish the failing acceptance tests.** Assert dropboxPath('vaults/a/objects/b') equals '/vaults/a/objects/b'; traversal and leading slash input reject. Cancel leaves saved account unchanged. Simulate two simultaneous refresh requests and assert SDK refresh runs once.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(dropboxPath('vaults/a/objects/b')).toBe('/vaults/a/objects/b');
expect(() => dropboxPath('../b')).toThrow('configuration');
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/dropbox-session.test.ts **tests**/dropbox-storage.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Use official Auth.startOAuth2PKCE and selected SDK credential renewal. Integrator applies exact SDK activity and callback declarations, not hushvault generic prefix matching. Retrieve SDK completion on resume and persist renewal credentials in secure native storage. Use a fresh transaction after process loss. Check account ID before destination use; Dropbox App Folder root is already scoped, so do not append Apps/HushVault. Implement list continuation and distinguish not-found from denied access.

Contract kernel:

```ts
export function dropboxPath(key: string): string {
  if (
    !key ||
    key.startsWith('/') ||
    key.split('/').some(p => !p || p === '..' || p === '.')
  ) {
    throw new Error('configuration');
  }
  return `/${key}`;
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/dropbox-session.test.ts **tests**/dropbox-storage.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: dropbox sdk pkce and app folder"`. Do not include unrelated staged work.

**Acceptance:** Provider app installed and absent, offline renewal, revoked consent, real App Folder upload/download/restore. SDK owns PKCE; no app-secret input shown.

### Task 5: Microsoft MSAL and OneDrive approot

**Files:** Create `android/app/src/main/java/com/hushvault/providers/MicrosoftAuthModule.kt`, `src/providers/microsoftSession.ts`, `src/providers/oneDriveRoot.ts`, `__tests__/microsoft-session.test.ts`. Modify OneDrive branches in `src/auth/providerAuth.ts` and `src/storage/connectors.ts`.

**Interfaces:** Export `createMicrosoftSession(native: NativeMicrosoftSession): AccountSession`; native connect/acquire/disconnect/cancel as defined for Google with NativeMicrosoftAccess of the same field shape. Export `oneDriveAppRootUrl(): string`. Store account home-account identifier rather than display email as identity.

- [ ] **Step 1: Establish the failing acceptance tests.** Assert oneDriveAppRootUrl() is the special approot URL. Fetch fixture must fail any attempt to create /me/drive/root/children. Add tenant denial, interaction-required and account mismatch cases.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(oneDriveAppRootUrl()).toBe(
  'https://graph.microsoft.com/v1.0/me/drive/special/approot',
);
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/microsoft-session.test.ts **tests**/onedrive-storage.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Use MSAL public client supporting personal and organizational accounts. Register package/signature hash and generated msauth redirect exactly. SDK manages cache and silent acquisition; interaction-required prompts only on user action. Request delegated app-folder permission and identity scope only where needed. Resolve approot, persist driveId/itemId in secure destination metadata, and address descendants by IDs. Handle @odata.nextLink and upload sessions. Never silently fall back to broader Files.ReadWrite permissions.

Contract kernel:

```ts
export function oneDriveAppRootUrl(): string {
  return 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/microsoft-session.test.ts **tests**/onedrive-storage.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: microsoft msal and onedrive approot"`. Do not include unrelated staged work.

**Acceptance:** Personal and organizational accounts, tenant policy refusal, broker/browser variants, signed build and account removal. A consumer-account pass does not certify organizational support.

### Task 6: Nextcloud, WebDAV and Hetzner

**Files:** Create `src/providers/nextcloudLogin.ts`, `src/providers/webdavSetup.ts`, `__tests__/nextcloud-login.test.ts`. Modify `src/storage/connectors.ts` WebDAV branch and provider registry.

**Interfaces:** Export `nextcloudLogin(server: string, signal: AbortSignal): Promise<{server: string; loginName: string; appPassword: string}>` and `validateStorageUrl(value: string): URL`. `connectManual(input: ManualConnectionInput, signal): Promise<ConnectResult>` stages secure secrets. Define ManualConnectionInput as discriminated provider union for webdav/hetzner with endpoint, username, appPassword and folder, or nextcloud with server.

- [ ] **Step 1: Establish the failing acceptance tests.** Reject http, embedded credentials and fragments. Test pending poll, approved poll, cancellation and expiry. Cross-origin password destination requires explicit trusted-server validation and must not receive credentials automatically.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(() => validateStorageUrl('https://user:secret@example.com')).toThrow(
  'configuration',
);
expect(() => validateStorageUrl('http://example.com')).toThrow('configuration');
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/nextcloud-login.test.ts **tests**/webdav-storage.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** POST Nextcloud Login Flow v2, open returned browser login, poll official endpoint with bounded timeout/backoff and abort support. Validate discovered URLs before dispatch; reject unexpected origins by default with clear server configuration explanation. Securely store returned app password, never primary password. Encode WebDAV path segments individually, namespace-aware parse PROPFIND, handle multistatus/207, escaped names and pagination where supported. Hetzner uses assigned hostname/subaccount, not inferred account data. HTTPS certificate errors fail closed.

Contract kernel:

```ts
export function validateStorageUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('configuration');
  }
  return url;
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/nextcloud-login.test.ts **tests**/webdav-storage.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: nextcloud, webdav and hetzner"`. Do not include unrelated staged work.

**Acceptance:** Real Nextcloud server, generic WebDAV and Hetzner each pass independently. Login poll cancellation stops network work; password never appears in logs or connection metadata.

### Task 7: Five S3 presets and file-based transfers

**Files:** Create `src/providers/s3Presets.ts`, `src/providers/s3Setup.ts`, `__tests__/s3-presets.test.ts`. Modify `src/storage/awsSigV4.ts` and S3 branches in `src/storage/connectors.ts`.

**Interfaces:** Define `S3Setup = {provider: 'amazon-s3'|'cloudflare-r2'|'backblaze-b2'|'wasabi'|'minio-custom'; endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; sessionToken?: string; forcePathStyle: boolean}`. Export `normalizeS3Setup(input: S3Setup): S3Setup` and `connectS3(input: S3Setup, signal: AbortSignal): Promise<ConnectResult>`. Transport implements BackupStore.

- [ ] **Step 1: Establish the failing acceptance tests.** R2 region normalizes to auto; session token is signed and sent, never omitted. Test XML continuation, empty objects, escaped keys, bucket-only policy, skew, wrong region, aborted multipart and multipart completion failure.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(
  normalizeS3Setup({
    ...validSetup,
    provider: 'cloudflare-r2',
    region: 'us-east-1',
  }).region,
).toBe('auto');
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/s3-presets.test.ts **tests**/s3-storage.test.ts **tests**/aws-sigv4.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** AWS uses chosen region, R2 exact account/jurisdiction endpoint with auto, B2 bucket endpoint and scoped non-master key, Wasabi matching regional endpoint, MinIO explicit endpoint/addressing. Require HTTPS and reject embedded URL credentials. Preserve session token securely. Stream ciphertext files, implement multipart with bounded concurrency and abort cleanup. Retry transient requests with backoff and Retry-After; reconcile ambiguous upload completion by object verification, never ETag-as-digest. Do not require ListBuckets for manually supplied buckets.

Contract kernel:

```ts
export function normalizeS3Setup(input: S3Setup): S3Setup {
  const endpoint = new URL(input.endpoint);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.hash
  ) {
    throw new Error('configuration');
  }
  if (!input.bucket || !input.accessKeyId || !input.secretAccessKey)
    throw new Error('configuration');
  return {
    ...input,
    region: input.provider === 'cloudflare-r2' ? 'auto' : input.region,
  };
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/s3-presets.test.ts **tests**/s3-storage.test.ts **tests**/aws-sigv4.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: five s3 presets and file-based transfers"`. Do not include unrelated staged work.

**Acceptance:** Separate live evidence for all five labels. Local MinIO passing does not certify AWS/R2/B2/Wasabi. R2 credential setup remains dashboard-only.

### Task 8: Independent folder backup through Android SAF

**Files:** Create `android/app/src/main/java/com/hushvault/providers/FolderBackupModule.kt`, `src/providers/folderStore.ts`, `__tests__/folder-backup.test.ts`. Modify `src/platform/folderExport.ts` and `src/storage/EncryptedFolderStorage.ts`.

**Interfaces:** Export `connectFolder(signal: AbortSignal): Promise<ConnectResult>` and `createFolderStore(treeUri: string): BackupStore`. Native bridge provides chooseTree, persistGrant, read/write/list/remove against content URIs and file streams; chooseTree returns `{uri: string; label: string}|null`.

- [ ] **Step 1: Establish the failing acceptance tests.** Picker null returns cancelled and never substitutes app-private directory. Revoked persisted grant returns consent-required. Interrupted write cannot create an accepted snapshot.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
native.chooseTree.mockResolvedValue(null);
expect(await connectFolder(signal)).toEqual({ kind: 'cancelled' });
expect(native.persistGrant).not.toHaveBeenCalled();
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/folder-backup.test.ts **tests**/encrypted-folder-storage.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Launch ACTION_OPEN_DOCUMENT_TREE; retain supported read/write grants with takePersistableUriPermission. Resolve each safe relative segment through DocumentsContract; never concatenate content URI strings into filesystem paths. Verify probe bytes and handle provider refusal of directory creation. Write snapshot last and verify complete content; remote document providers do not all support atomic rename. Label unsupported document provider honestly. Existing private export remains legacy data, not independent backup.

Contract kernel:

```kotlin
const intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/folder-backup.test.ts **tests**/encrypted-folder-storage.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: independent folder backup through android saf"`. Do not include unrelated staged work.

**Acceptance:** Phone local folder, USB removal/reconnect, persisted grant after restart and independent restored test install. Do not uninstall the user's real vault for testing.

### Task 9: Versioned recoverable backup and safe restore

**Files:** Create `src/backup/format.ts`, `src/backup/uploadSnapshot.ts`, `src/backup/restoreSnapshot.ts`, `__tests__/backup-recovery.test.ts`. Modify `src/storage/sync.ts`, `src/repositories/VaultRepository.ts`, `src/repositories/manifestRepository.ts`.

**Interfaces:** Copy BackupSnapshot from design. Define `PreparedSnapshot = {snapshot: BackupSnapshot; objects: {id: string; source: BlobSource}[]; encodedSnapshot: BlobSource}`. Export `uploadSnapshot(store: BackupStore, prepared: PreparedSnapshot, signal: AbortSignal): Promise<void>`. Export `restoreSnapshot(store: BackupStore, snapshotKey: string, password: string, target: EmptyVaultTarget, signal: AbortSignal): Promise<void>`. EmptyVaultTarget exposes `stage(): Promise<string>`, `activate(stagingUri: string): Promise<void>`, `discard(stagingUri: string): Promise<void>`; activate must fail if target is nonempty.

- [ ] **Step 1: Establish the failing acceptance tests.** Mock second object upload failure and assert snapshot key was never put. Round-trip using actual vault crypto fixtures, not mocked decrypt: wrong password, malicious KDF, altered config/manifest/object, missing object, cancelled restore and nonempty target all preserve original data.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
store.put.mockRejectedValueOnce(new Error('network'));
await expect(uploadSnapshot(store, prepared, signal)).rejects.toThrow(
  'network',
);
expect(store.put.mock.calls.some(([key]) => key.includes('/snapshots/'))).toBe(
  false,
);
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/backup-recovery.test.ts **tests**/vault.test.ts **tests**/vault-repository.test.ts **tests**/sync.test.ts

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Prepare a coherent repository snapshot under a short repository lock, retaining referenced encrypted files during upload. Generate random vault/snapshot IDs once and persist them for resume. Validate identifier alphabet, serialized snapshot size and combined scrypt work/memory before derivation. Include wrapped config and encrypted manifest; eliminate new plaintext MIME sidecars. Stream objects, commit snapshot last. Restore to staging, authenticate all content and digests, then atomically activate only empty target. Legacy upgrade requires unlocked original device; never delete old uploads. Keep existing file size limit until real memory tests support increasing it.

Contract kernel:

```ts
export async function uploadSnapshot(
  store: BackupStore,
  prepared: PreparedSnapshot,
  signal: AbortSignal,
): Promise<void> {
  const { snapshot } = prepared;
  const safeId = /^[A-Za-z0-9_-]{1,128}$/;
  if (
    ![
      snapshot.vaultId,
      snapshot.snapshotId,
      ...prepared.objects.map(o => o.id),
    ].every(id => safeId.test(id))
  ) {
    throw new Error('corrupt');
  }
  const base = `vaults/${snapshot.vaultId}`;
  for (const object of prepared.objects) {
    signal.throwIfAborted();
    await store.put(`${base}/objects/${object.id}`, object.source, signal);
  }
  signal.throwIfAborted();
  await store.put(
    `${base}/snapshots/${snapshot.snapshotId}.json`,
    prepared.encodedSnapshot,
    signal,
  );
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/backup-recovery.test.ts **tests**/vault.test.ts **tests**/vault-repository.test.ts **tests**/sync.test.ts Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: versioned recoverable backup and safe restore"`. Do not include unrelated staged work.

**Acceptance:** Fresh empty test vault restores media using only chosen provider and original vault password. Previous snapshots survive upload failure. Public snapshot contains no unwrapped key, media filename or plaintext MIME.

### Task 10: Conditional Box authorization broker

**Files:** Create `services/box-auth/package.json`, `services/box-auth/src/server.ts`, `services/box-auth/src/sessionStore.ts`, `services/box-auth/src/boxTokens.ts`, `services/box-auth/test/session.test.ts`, `src/providers/boxSession.ts`. Modify Box connector and provider availability registry.

**Interfaces:** Implement the five endpoints in the design verbatim. Export `createBoxSession(brokerOrigin: string): AccountSession`. Broker session store exposes atomic `consumeHandoff(id: string, verifierHash: string): Promise<BrokerSession>` and serialized `withRefreshLock<T>(sessionId: string, work: () => Promise<T>): Promise<T>`. BrokerSession is `{id: string; boxAccountId: string; bearerHash: string; encryptedRefreshToken: string; expiresAt: number}`. Raw bearer returned once only.

- [ ] **Step 1: Establish the failing acceptance tests.** Node test runner: wrong state/verifier, expired handoff, concurrent double completion and wrong bearer reject. Two access requests must trigger one refresh and use persisted rotated token. Restart must retain valid session state. Check responses and logs contain no refresh token.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
assert.equal(secretHash('same'), secretHash('same'));
assert.notEqual(newOpaqueSecret(), newOpaqueSecret());
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** In services/box-auth, define npm test to compile TypeScript then run node --test on compiled test files; run npm test. Also run root npm test -- --runTestsByPath **tests**/box-storage.test.ts.

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Use a separate TypeScript Node service with persistent transactional database; SQLite is acceptable only for a single-instance deployment. Record this deployment constraint. Random 256-bit states/verifiers, five-minute transaction expiry, SHA-256 bearer hashes, envelope-encrypted Box refresh credentials with managed server key. HTTPS allowlisted callback/origin, rate limits and request-size limits. Never redirect with access token. Serialize token rotation and persist before replying. Ambiguous consumed-refresh failure requires reconnect. No deployment in this task; gate app UI until owner chooses hosting/domain and stores secret server-side.

Contract kernel:

```ts
import { createHash, randomBytes } from 'node:crypto';
export const newOpaqueSecret = (): string =>
  randomBytes(32).toString('base64url');
export const secretHash = (value: string): string =>
  createHash('sha256').update(value).digest('hex');
// Store only secretHash(bearer); encrypted provider credentials use a separate managed key.
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** In services/box-auth, define npm test to compile TypeScript then run node --test on compiled test files; run npm test. Also run root npm test -- --runTestsByPath **tests**/box-storage.test.ts. Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: conditional box authorization broker"`. Do not include unrelated staged work.

**Acceptance:** Local protocol tests can pass without deployment. Box remains unavailable publicly until hosted callback, secret management, real account renewal and upload/download/restore pass. Broker's account access trust boundary is disclosed.

### Task 11: Provider catalog, official logos and complete UI states

**Files:** Create `src/screens/BackupScreen.tsx`, `src/screens/RestoreScreen.tsx`, `src/providers/catalog.ts`, `assets/providers/SOURCES.md`, `__tests__/backup-ui.test.tsx`. Modify `src/screens/SettingsScreen.tsx`, `src/components/ProviderMark.tsx`, `App.tsx`, `src/navigation/types.ts` and `src/platform/WebVaultApp.tsx`. The integrator owns shared navigation edits.

**Interfaces:** Export `ProviderCatalogEntry = {id: ProviderId; label: string; section: 'accounts'|'servers'|'advanced'|'folder'; available: boolean; unavailableReason?: string}`. Screens consume ConnectionManager methods from Task 2 and BackupStore from provider factories. Define `BackupState = {kind:'idle'}|{kind:'preparing'}|{kind:'uploading';done:number;total:number}|{kind:'committing'}|{kind:'complete';completedAt:string}|{kind:'failed';message:string}`. Complete timestamp is persisted only after uploadSnapshot resolves.

- [ ] **Step 1: Establish the failing acceptance tests.** Render failed backup state and assert no success timestamp or complete label. Render unavailable provider and assert connect disabled with reason. Test cancellation preserves active destination, long email wraps and password remains masked. Use Testing Library accessibility role queries, not snapshots alone.

Focused assertion example, with the task's typed fixtures and injected doubles:

```ts
expect(backupStatusText({ kind: 'failed', message: 'network' })).toBe(
  'Backup incomplete. Your previous backup is still available.',
);
```

- [ ] **Step 2: Run the focused check and capture the expected failure.** npm test -- --runTestsByPath **tests**/backup-ui.test.tsx **tests**/provider-setup-ui.test.tsx **tests**/hushvault-responsive-ui.test.tsx **tests**/hushvault-settings-ui.test.tsx

- [ ] **Step 3: Implement this task's behavior in small reviewed increments.** Implement exact flows from the UI table in design: account chooser/consent/check/summary; server guided login; advanced bucket form; SAF. Route first-run restore before vault creation. Use supplied HushVault logo and official vendor assets with source/license record; no invented logos. All form states include keyboard-safe scrolling, inline errors and retry. User controls reconnect and account switching. Native/browser auth backgrounding must still lock vault, preserve pending connection transaction and never persist decrypted media to resume. Show accurate unsupported states and no invented quota.

Contract kernel:

```ts
export function backupStatusText(state: BackupState): string {
  switch (state.kind) {
    case 'idle':
      return 'Ready to back up';
    case 'preparing':
      return 'Preparing backup';
    case 'uploading':
      return `Uploading ${state.done} of ${state.total}`;
    case 'committing':
      return 'Saving recovery information';
    case 'complete':
      return 'Backup complete';
    case 'failed':
      return 'Backup incomplete. Your previous backup is still available.';
  }
}
```

- [ ] **Step 4: Repeat the focused check until all listed cases pass.** npm test -- --runTestsByPath **tests**/backup-ui.test.tsx **tests**/provider-setup-ui.test.tsx **tests**/hushvault-responsive-ui.test.tsx **tests**/hushvault-settings-ui.test.tsx Record any hosted/native check as unverified until actually performed.

- [ ] **Step 5: Review and commit only task-owned changes.** Inspect `git diff` and `git diff --cached`, stage explicit files/hunks from this task, then commit with `git commit -m "feat: provider catalog, official logos and complete ui states"`. Do not include unrelated staged work.

**Acceptance:** Every design table row and every error path is reachable. UI checked at all six specified sizes and three font scales. TalkBack, keyboard, safe areas, back navigation and real native permission returns pass.

## Final integration and release acceptance

- [ ] Integrator registers the selected native modules in `MainApplication.kt`, applies SDK manifest/Gradle requirements, and verifies exact callback URI parsing, cold-start handling, concurrent requests and cancellation. Remove the old generic OAuth path only after migrated providers pass.
- [ ] Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run scan:secrets` and `npm run scan:em-dash`. Record baseline unrelated failures separately, never suppress tests to obtain green output.
- [ ] Build debug and signed release only in the authorized execution phase. Verify both signing registrations and account chooser behavior on the Wi-Fi ADB phone. Reconnect ADB using observed device details, never a remembered IP.
- [ ] For every enabled provider: connect, cancel, deny, retry offline, expire/revoke access, switch account, upload disposable photo/video, download, and independently restore to an empty test vault. Compare bytes after authenticated decryption. Disconnect and confirm backup survives.
- [ ] Test timeout/429/quota/permission errors and process death during authentication, upload and restore. No false success or destroyed prior connection.
- [ ] Confirm metadata leakage statement: remote object names are opaque; no new plaintext MIME sidecars, vault passwords or decrypted manifest. Ciphertext sizes and storage timestamps remain observable.
- [ ] Check 320x568, 360x800, 390x844, 600x960, 844x390 and 1280x900. Check Android font scales 1.0, 1.3 and 2.0. Exercise every catalog, form, permission return, connected, progress, failed, restore and disconnect screen with keyboard shown.
- [ ] Capture screenshots with personal account details redacted. Verify 48dp targets, growing 52dp buttons, safe areas, long labels, no clipping, TalkBack order and loading announcements.
- [ ] Record per-provider results in `docs/providers/acceptance.md`: app commit, SDK versions, device/OS, debug or release, account class, test namespace, date, screenshots and pass/fail/blocked. Delete only disposable remote test objects whose exact keys were recorded and authorized for cleanup.
- [ ] Security review gates public availability: token handling, callback validation, least privilege, KDF bounds, authenticated restore, Box rotation and migration. Independent review before merge, not a worker's own passing summary.

## Inputs needed at execution gates

1. Google Cloud project and Android OAuth registration for `com.hushvault`, Drive API/consent setup and public debug/release fingerprints.
2. Dropbox app key/App Folder configuration and Microsoft public client ID/generated Android config.
3. Box client ID plus owner-chosen HTTPS domain, hosting and managed secret location. Never paste client secret into chat.
4. Disposable provider accounts or bucket-scoped credentials entered locally by the owner, test media and an empty restore target.
5. Available phone and owner interaction for account selection and consent.

## Planning self-review

Coverage: native account flows Tasks 3-5; server storage Task 6; five S3 presets Task 7; independent folder Task 8; restore and legacy recovery Task 9; Box Task 10; all UI states/logos Task 11; secure switching and browser migration Task 2. Additional vendors are explicitly feasibility-gated, not promised.

Open evidence gates are SDK version compatibility, developer registrations, hosted Box configuration and real-device/provider acceptance. These are deliberately not marked passed. No application code, dependencies, builds or tests were changed/run by writing this plan.
