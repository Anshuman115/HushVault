# Storage providers

## Common interface

`StorageProvider` exposes:

- `upload(id, bytes, metadata)`
- `download(id)`
- `list()`
- `delete(id)`
- `setMetadata(id, metadata)`
- `getMetadata(id)`

All IDs are random HushVault object IDs. Original filenames stay in the encrypted manifest and are not used as remote names.

All cloud connectors below use real requests and each has an automated end-to-end test against a real local server built for that test (`__tests__/webdav-storage.test.ts`, `__tests__/google-drive-storage.test.ts`, `__tests__/s3-storage.test.ts`, `__tests__/dropbox-storage.test.ts`, `__tests__/onedrive-storage.test.ts`, and `__tests__/box-storage.test.ts`). None have been exercised against a real hosted consumer account; a local test server proves the protocol implementation, not a live vendor integration.

## LocalDummyStorage

A deterministic in-memory provider used by tests and local development. It copies byte arrays on upload and download, rejects duplicate IDs, returns sorted listings, and gives useful missing-object errors.

## WebDAV

`WebDavStorage` accepts an HTTPS endpoint, username, and app password. Real PUT/GET/DELETE for objects, PROPFIND (Depth: 1) for listing, and a companion `<id>.meta.json` object per item to carry metadata (plain WebDAV has no portable custom-property store across server implementations). TLS certificate handling and retry/backoff policy have not been hardened for flaky networks.

## Google Drive

`GoogleDriveStorage` uses Drive REST v3 with a refreshable OAuth credential: multipart create/update, `alt=media` download, `files.list` for both lookup-by-name and listing, and Drive's native `properties` field for metadata (no companion file needed here). The app-side OAuth flow uses PKCE, creates or reuses a normal `HushVault` folder, and does not ship a client secret. `appDataFolder` is intentionally not used because uninstalling the app can delete app data stored there, which is a poor recovery story. The default build reports setup-required until a public client ID is installed.

## S3-compatible storage

`S3Storage` implements AWS Signature Version 4 directly against the published algorithm (`src/storage/awsSigV4.ts`, using `@noble/hashes` HMAC-SHA256, no AWS SDK dependency) and uses path-style addressing so it also works against non-AWS S3-compatible endpoints (MinIO, Backblaze B2's S3 API, etc). The signer is checked against an independent reference implementation using Node's built-in `crypto` module in `__tests__/aws-sigv4.test.ts`, and the connector itself is proven end to end (including a real signature-mismatch rejection) in `__tests__/s3-storage.test.ts`. Metadata rides on a companion `<id>.meta.json` object, same approach as WebDAV.

## Dropbox

`DropboxStorage` uses Dropbox API v2 with a refreshable OAuth credential: `files/upload` and `files/download` on the content API, `files/list_folder` and `files/delete_v2` on the RPC API. The app-side OAuth flow creates or reuses a `/HushVault` folder and the adapter keeps its object paths below that root. Metadata rides on a companion `<id>.meta.json` object because Dropbox custom file properties require a pre-registered template in the App Console.

## OneDrive

`OneDriveStorage` uses Microsoft Graph bearer requests under a `HushVault` folder. It supports upload, download, list, delete, and metadata sidecars. OAuth requests the app-folder and offline scopes when the Microsoft client ID is configured.

## Box

`BoxStorage` uses Box content and folder APIs. It stores objects in a dedicated `HushVault` folder, uploads with multipart content requests, and uses a companion `<id>.meta.json` object for metadata.

## Encrypted folder export

`EncryptedFolderStorage` writes random object IDs and JSON metadata sidecars to a private HushVault export directory on Android. It is a second encrypted local copy, not a cloud service. Browser builds report that folder export needs an explicit browser folder permission rather than silently writing to an unknown location.

## OAuth sign-in

`src/auth/oauth.ts` implements authorization-code PKCE, state validation, token exchange, expiry checks, and refresh. `src/auth/providerAuth.ts` owns provider account labeling and dedicated-folder preparation. Tokens are stored through the Keychain-backed provider config service. `src/auth/oauthClients.ts` contains public client configuration only; empty client IDs intentionally produce a setup-required message.

## Mega

Not implemented. Mega does not have a REST API like the four above; it uses a proprietary protocol (session derivation from email/password, per-node AES keys, chunked upload with MAC chaining over a custom JSON-RPC transport). Building this is a substantially larger, higher-risk undertaking than the other four combined and has not been started.

## No hosted backend

There is no server that sees plaintext. The app does not claim a provider is connected until OAuth or advanced configuration completes and the provider returns a real response. Storage configuration is not a network test. Disconnect clears local provider credentials and does not delete remote ciphertext.

## Provider configuration storage

The selected provider type and its credentials are stored via `platform/providerConfig` (Android Keystore-backed `react-native-keychain` natively, `localStorage` on web) so setup survives an app restart, mirroring how the vault password wrapper is stored. `SettingsScreen` exposes a "Sync now" action that resolves the configured provider and runs `syncAllItems` against it.
