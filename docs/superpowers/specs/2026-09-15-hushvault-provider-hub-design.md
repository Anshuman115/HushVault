# HushVault Provider Hub Design

## Goal

Make optional backup understandable for everyday users and extensible for future storage services. Consumer users connect a storage account through the provider's browser consent screen. Advanced users can still configure WebDAV or S3-compatible storage. HushVault stores encrypted media only and never sends plaintext to a provider.

## Product behavior

The Cloud Storage screen has three groups:

1. **On this device**
   - On device only, selected by default.
   - Encrypted folder export, which writes ciphertext and metadata to a user-selected local directory when the platform supports it.
2. **Connect an account**
   - Google Drive.
   - Dropbox.
   - Microsoft OneDrive.
   - Box.
   - Each card has the provider mark, a plain explanation, a Connect or Connected action, the account label when available, and Disconnect.
3. **Advanced storage**
   - WebDAV.
   - Amazon S3.
   - Cloudflare R2.
   - Backblaze B2.
   - Wasabi.
   - MinIO or custom S3 endpoint.

S3 presets use the same signed S3 adapter with a provider-specific endpoint and a clear custom endpoint escape hatch. This gives users more than one vendor without duplicating the protocol implementation.

The screen explains that HushVault creates a dedicated `HushVault` folder or app folder where possible. It also explains that provider metadata can reveal object size, timing, and account information, while object bytes remain ciphertext.

## Authentication design

Google Drive, Dropbox, OneDrive, and Box use authorization-code OAuth with PKCE:

1. HushVault generates a state value and PKCE verifier.
2. HushVault opens the provider authorization URL in the system browser.
3. The provider redirects to the HushVault callback.
4. HushVault validates state, exchanges the code, and stores access and refresh credentials in Android Keychain.
5. HushVault refreshes an expired access token before sync and updates the stored credential.
6. HushVault discovers or creates the provider-specific backup folder and saves its remote ID in the provider config.

Client IDs are public application configuration and are read from one typed configuration module. No client secret is shipped in the app. If a required client ID is absent, the UI shows `Sign-in setup is not available in this build` and points to the setup documentation instead of opening a broken flow.

The Android manifest registers one HushVault callback scheme. The OAuth platform adapter owns browser opening, callback subscription, cancellation, and cleanup. The web adapter uses the same protocol helpers but reports that browser OAuth requires a configured HTTPS callback.

Legacy access-token configurations remain parseable for migration and automated connector tests. The user-facing screen no longer exposes raw access-token fields for consumer providers.

## Provider architecture

Add a provider registry with typed definitions:

- `id`, `label`, `group`, `description`, and `mark`.
- `authMode`: `none`, `oauth`, `webdav`, `s3`.
- `createStorage(config)` for the sync layer.
- `connect()` and `disconnect()` for OAuth providers.
- `validateConfig()` for advanced providers.

The sync layer continues to depend only on `StorageProvider`. OAuth refresh and provider-specific folder discovery happen before the adapter is used. No screen or sync call branches on every provider name.

New protocol adapters:

- `OneDriveStorage` using Microsoft Graph app-folder paths and bearer authentication.
- `BoxStorage` using Box content APIs and a HushVault folder.

Google Drive and Dropbox adapters are updated to accept refreshable OAuth credentials while keeping their current real HTTP behavior. WebDAV and S3 remain available for self-hosted and technical users. S3 presets share `S3Storage` and do not create separate connector classes.

## Configuration and security

Provider configuration is a discriminated union. OAuth credentials include provider ID, access token, optional refresh token, expiry timestamp, account label, and remote folder ID. Advanced credentials retain their current fields. All native credentials stay Keychain-backed. Web local storage remains a development-only limitation and displays a browser warning.

Disconnect removes the provider configuration and stored refresh credentials. It does not delete remote ciphertext by default. Deleting remote data requires an explicit separate action in a later feature.

Tokens are never logged, placed in accessibility labels, included in error strings, or persisted in the vault manifest. Network errors identify the provider and operation without echoing request headers or response bodies.

## UI and responsive behavior

The provider screen keeps the HushVault ivory, sage, and forest system. Consumer provider cards use a two-column layout on wide screens and one column on phones. Advanced presets use compact cards with a Configure action. Forms remain scrollable and respect safe-area and keyboard insets. All controls are at least 48dp and support screen-reader labels.

Connection states are explicit:

- Not connected: Connect.
- Connecting: Opening secure sign-in.
- Connected: account label, provider name, Disconnect, and Test backup.
- Error: actionable message and Retry.

The sync result reports the provider and counts without claiming success until the remote request returns successfully.

## Failure handling

- User cancels OAuth: return to the provider screen with no config change.
- State mismatch or malformed callback: reject and show a generic sign-in error.
- Token exchange fails: keep old config and show Retry.
- Refresh fails: mark the provider disconnected, preserve encrypted local media, and ask the user to reconnect.
- Folder discovery or creation fails: do not save a half-connected provider.
- Provider returns unauthorized, rate limited, or unavailable: show a provider-specific actionable message while continuing per-item failure isolation during bulk sync.
- Unsupported browser callback configuration: show setup guidance without attempting a network call.

## Testing and acceptance

Automated tests must cover:

- OAuth state and PKCE generation and validation.
- Token exchange parsing, expiry checks, and refresh persistence.
- Provider config round trips and legacy-token migration.
- Provider registry completeness and S3 preset mapping.
- OneDrive and Box upload, download, list, metadata, and delete against real local protocol-shaped HTTP servers.
- Existing Google Drive, Dropbox, WebDAV, S3, sync, repository, and UI tests.
- No credential or plaintext leakage in serialized config, logs, or uploaded ciphertext.

Verification must include:

- `npm test -- --runInBand --silent`.
- `npm run typecheck`.
- `npm run lint`.
- `npm run web:build`.
- `./gradlew :app:assembleDebug`.
- Physical Android checks for provider browsing, scrolling, large font scale, OAuth setup-required state, advanced configuration, and on-device-only reset.

Live provider sign-in remains conditional on supplied provider client IDs and callback registrations. The implementation must report this boundary clearly and must not call a flow live without those values.
