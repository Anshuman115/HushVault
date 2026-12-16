# HushVault provider authentication, backup and UI contract

Status: proposed execution contract requested by user. Planning only; implementation belongs to later subagents. Companion: `2026-09-15-provider-auth-research.md`.

## Product decisions

Revision precedence: [confirmed product behavior](2026-09-15-confirmed-product-behavior-design.md) records the subsequent user decisions and overrides conflicting text below. In particular, snapshots are destination subsets, restore may combine historical sources in empty staging, recovery keys supplement passwords, photo backup is background/Wi-Fi, videos require selection, and disabled providers display Coming soon. Provider authentication contracts remain applicable.

Android is the production target. Google connection opens Google's native account UI for accounts on the phone. Use AuthorizationClient for Drive permission; add Credential Manager only if a separately justified HushVault identity feature is required. An ID token is not a Drive access token. The system controls drawer/dialog appearance, including account count and Play services variation.

Keep one active backup destination, matching the current persisted configuration. Switching destinations connects and verifies a candidate before replacing the active destination; failed or cancelled switches preserve the old connection. Multi-destination replication and automatic two-way deletion are separate product work. Label the feature Backup, not bidirectional sync. Include explicit restore because uploading isolated ciphertext is not a recoverable backup.

Native SDKs own Google/MSAL account sessions; Dropbox SDK owns PKCE flow and renewal. JS receives short-lived access only when needed. Persist opaque account handles and destination metadata. Manual storage secrets remain in Android secure storage. Box gets a separate, conditional broker. The broker cannot decrypt vaults but does have account access within its scopes; disclose that trust boundary.

No app-owned pooled storage. Users select their own accounts or buckets. No automatic remote deletion on disconnect, local deletion, provider change or app reinstall.

## Mandatory constraints

- User-facing name is HushVault. Preserve `com.hushvault` application ID during this project.
- No em dash in new documentation or app copy.
- Retain existing vault cryptography and associated-data strings; migrations require compatibility tests.
- No developer client secrets in Android, web bundles, source history or logs.
- Do not put OAuth refresh tokens or manual storage secrets in browser localStorage.
- Preserve existing staged, unstaged and untracked work; no bulk commit or cleanup.
- Native dialogs remain platform-controlled. Do not draw a fake Google account list.
- Release provider availability requires a real account upload, download and restore pass.
- No builds, tests, package installs, device interactions or application changes during this planning turn.

## Architecture and interfaces

New `src/providers/contracts.ts` defines a provider-neutral boundary; existing `StorageProvider` remains behind transport adapters until migrated.

```ts
export type ProviderId =
  | 'google-drive'
  | 'dropbox'
  | 'onedrive'
  | 'box'
  | 'nextcloud'
  | 'webdav'
  | 'hetzner'
  | 'amazon-s3'
  | 'cloudflare-r2'
  | 'backblaze-b2'
  | 'wasabi'
  | 'minio-custom'
  | 'folder';
export type Connection = {
  version: 2;
  id: string;
  provider: ProviderId;
  accountId: string;
  accountLabel: string;
  credentialRef: string;
  destinationId: string;
};
export type Access = { token: string; accountId: string; expiresAt?: number };
export type ConnectResult =
  | { kind: 'connected'; connection: Connection }
  | { kind: 'cancelled' };
export type ProviderErrorCode =
  | 'network'
  | 'cancelled'
  | 'consent-required'
  | 'configuration'
  | 'forbidden'
  | 'quota'
  | 'rate-limit'
  | 'corrupt'
  | 'unsupported'
  | 'account-mismatch';
export interface AccountSession {
  connect(signal: AbortSignal): Promise<ConnectResult>;
  acquire(connection: Connection, interactive: boolean): Promise<Access>;
  disconnect(connection: Connection): Promise<void>;
}
export type BlobSource = { uri: string; length: number };
export interface BackupStore {
  put(key: string, source: BlobSource, signal: AbortSignal): Promise<void>;
  get(key: string, targetUri: string, signal: AbortSignal): Promise<void>;
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ keys: string[]; cursor?: string }>;
  remove(key: string): Promise<void>;
}
```

Manual/folder adapters do not implement AccountSession. `src/providers/connectionManager.ts` consumes separate `connectManual` and `connectFolder` operations returning ConnectResult. Its dependency interface exposes `verify(connection, signal): Promise<void>`, `read(): Promise<Connection | null>`, `write(connection: Connection | null): Promise<void>`, and `cleanupCandidate(connection): Promise<void>`. Native credential stores implement reference lookup internally; no account credential is copied into the Connection object.

`switchConnection(candidate: ConnectResult, signal: AbortSignal): Promise<ConnectResult>` verifies and persists only a connected candidate. New account credentials are staged under a new reference and cleaned on failure. A generation counter invalidates callbacks after disconnect/switch. Single-flight refresh per connection prevents refresh-token races. Network/timeouts/429 do not delete credentials. Consent revocation returns `consent-required`; the UI offers reconnect. Never silently switch Google or Microsoft accounts when a saved account disappears.

## Backup format and recovery

Version 2 namespace: `vaults/<random-vault-id>/objects/<object-id>` and immutable `vaults/<vault-id>/snapshots/<snapshot-id>.json`. Transport keys must reject traversal/separators inside IDs. A snapshot is committed last, only after every referenced object upload has succeeded.

```ts
import type { VaultConfig, EncryptedEnvelope } from '../crypto/vault';
export type BackupSnapshot = {
  version: 2;
  vaultId: string;
  snapshotId: string;
  config: VaultConfig;
  manifest: EncryptedEnvelope;
};
```

The imports above are relative to `src/backup/format.ts`. Configuration includes salt/KDF parameters and the password-wrapped vault key, never the plaintext key or password. The encrypted manifest contains object inventory, digests and original metadata. Public framing exposes format, random identifiers, ciphertext sizes and storage timestamps. Do not claim that all metadata is hidden.

Snapshot reader validates structure, maximum serialized size and KDF work/memory budget before derivation; existing per-field bounds alone do not guarantee a safe combined work factor. Download to staging, unwrap key with original vault password, authenticate manifest, authenticate each object and verify its digest before activating restored data. Wrong password, interrupted restore or corrupted data must preserve any existing local vault. No restore that overwrites an existing vault without an explicit replacement action and recoverable local snapshot. Initial release defaults to restore only into an empty vault location.

Legacy ciphertext uploads are not promised to be self-restorable: reconstruct a version 2 snapshot from the still-unlocked original device. Keep legacy remote objects unchanged. If the original key/config/manifest is lost, report that the old backup is incomplete; do not fabricate recovery.

Upload failure leaves prior snapshots usable. Resume reuses verified ciphertext and stable IDs. Do not treat multipart ETags as plaintext or ciphertext hashes. No cloud garbage collection in first release. Cap imports to a size demonstrated on the real phone; retain the existing cap until file streaming and memory acceptance are complete. Native transport uploads encrypted files from app-private URIs to avoid base64 bridge copies.

## UI flows

Use existing BrandMark, Screen, SurfaceCard, Field, Button and SettingRow. Ivory `#f6f3ed`, forest `#10251f`, brand `#426f5b`, sage `#b7ccb9`. Use the supplied `assets/hushvault-logo.png`. Provider logos come from official brand assets with recorded source/license; do not generate or approximate vendor trademarks. A plain provider name is preferable to a fake logo while assets are pending.

### Catalog and connection

Settings -> Backup -> active destination summary or "Choose where to back up". Default section: Google Drive, Dropbox, OneDrive and available Box. "Your server" expands Nextcloud/WebDAV/Hetzner. "Advanced storage" expands five S3 choices. "Folder or external drive" opens the native directory picker. A configured-but-unreleased integration shows "Not available in this version" without a working-looking connect button.

| Flow             | Screens/actions                                                                                                                                          | Cancel/error behavior                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google           | Continue with Google -> native account chooser -> Drive permission if required -> Checking connection -> selected account and destination -> Back up now | Cancel quietly returns to catalog. Missing Play services offers explanation. Denied permission offers Retry. Never substitute an embedded webview. |
| Dropbox          | Continue with Dropbox -> SDK app/browser approval -> Checking connection -> App Folder summary                                                           | SDK cancellation returns to catalog. Process death requires restarting a fresh transaction.                                                        |
| OneDrive         | Continue with Microsoft -> MSAL account selection/browser/broker -> consent -> app folder summary                                                        | Admin restrictions get "Your organization has blocked access"; choose another account only on user action.                                         |
| Box              | Continue with Box -> trusted broker/Box approval -> single-use handoff -> account summary                                                                | Broker unavailable returns retryable error. No client-secret input in app.                                                                         |
| Nextcloud        | Server address -> Open sign-in -> server browser approval -> bounded polling -> directory summary                                                        | Stop cancels polling; expired transaction starts over. Validate returned server before sending app password.                                       |
| WebDAV / Hetzner | Address, username, app password, folder -> Check connection -> save                                                                                      | Field errors inline; certificate error cannot be bypassed by an insecure toggle.                                                                   |
| S3 presets       | Provider help -> endpoint/region where needed, bucket, access key, secret, optional session token -> Check connection -> save                            | Preserve typed values on retry, mask secrets, distinguish denied access from missing bucket/region mismatch.                                       |
| Folder           | Native folder picker -> persist grant -> check write/read -> destination label -> back up                                                                | Cancel preserves old destination; revoked permission offers Choose folder again. USB removal pauses backup.                                        |

Connection check writes/reads/removes a random encrypted probe only inside the candidate HushVault namespace. Declare this in the screen copy. Verify returned bytes, not just HTTP 200. If cleanup fails show the residual probe status; it must never delete an unrelated object.

### Connected, backup and restore states

Connected summary: provider logo/name, account label, destination, last completed backup timestamp, "Back up now", "Restore backup", "Change destination", "Disconnect". Do not show storage capacity unless provided by a supported API.

Backup states: preparing -> uploading X of Y -> saving recovery information -> complete. Partial failure: "Backup incomplete. Your previous backup is still available." Actions Retry and View details. A zero-item complete snapshot is distinguishable from a completed media backup. Cancel stops scheduling new uploads and retains resumable work; no false complete message.

Restore: first-run "Restore a backup" -> choose provider -> connect -> available snapshots -> vault password -> verify -> progress -> local vault. Password is entered into HushVault only. A lost password cannot be reset through Google sign-in. Existing vault route explains empty-vault restriction. Snapshot list does not expose decrypted media names before unlock.

Disconnect confirmation: "Disconnect this account? Your backups will remain in your storage account." Local credentials/cache are removed even if remote revoke is temporarily unavailable; explain pending revocation. Google grant revocation is project-wide in effect where applicable; do not revoke during a failed account switch. Remote delete is a distinct future feature.

### Layout acceptance

320x568, 360x800, 390x844, 600x960, 844x390 and 1280x900; Android text scaling 1.0/1.3/2.0. One column on phones, optional two columns from 600dp, content max width 600dp. Gutters 18dp phone/24dp wide, gap 16dp, card radius 18dp, minimum target 48dp, main button minimum 52dp height with text-driven growth. Safe-area and keyboard avoidance on every form. Long email/server names wrap without pushing actions offscreen. Back, TalkBack focus, contrast and loading announcements are acceptance checks. Native UI screenshots are evidence, not pixel-match targets controlled by HushVault.

## Box broker boundary

Do not deploy as part of local implementation. A small separately owned service holds Box client secret and encrypted refresh credentials. Use a pinned HTTPS origin owned by the developer, a persistent store with TTL and compare-and-swap, and a server encryption key in managed secrets. The phone owns a random session bearer stored in Keychain. Hash that bearer in server storage.

`POST /v1/box/sessions` creates a five-minute transaction bound to a SHA-256 handoff verifier challenge and allowlisted mobile callback. `GET /v1/box/callback` validates one-use state and exchanges Box code server-side, then redirects only an opaque handoff code. `POST /v1/box/sessions/:id/complete` validates the verifier, atomically consumes the handoff and issues the session bearer. `POST /v1/box/access` uses bearer auth to return a short-lived Box access token. `DELETE /v1/box/session` revokes and destroys the broker session. No tokens in URLs; no arbitrary redirect/token endpoints accepted from clients. Serialize Box refresh and atomically persist rotated tokens before returning access. An ambiguous refresh failure can require reconnect; never replay a single-use refresh indefinitely.

This adds backend operations and changes the trust boundary. Subagents may build and test the service locally, but the owner must supply domain, hosting and secret-manager configuration before deployment. Gate Box availability until that work is reviewed.

## Execution and external gates

Research/contract tasks precede implementation. Separate workers own Google, Dropbox, Microsoft, Box, advanced storage, folder access, backup recovery and UI. One integrator owns shared registries, native package registration, dependency versions and shared config migration. Consumers cannot change these interfaces silently.

External prerequisites: provider app registrations, test-user consent, device connection, signed release fingerprint and Box hosting choice. User enters passwords/consent personally. Tests use disposable media/accounts and unique namespaces. Production release requires signed-build native sign-in, encrypted upload/download and restoration into a separate empty test vault for each enabled provider.
