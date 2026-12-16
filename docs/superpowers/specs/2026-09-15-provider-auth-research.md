# HushVault provider research and credential guide

Research date: 2026-09-15. Planning only. This supersedes the generic callback assumptions in the earlier provider-hub plan. Recheck linked SDK releases before implementation; documentation is not evidence of a successful HushVault account connection.

## Evidence from the current source

- `src/auth/oauthClients.ts` assigns every provider the same custom callback and an empty client ID.
- `src/platform/oauth.ts` matches callback strings by prefix, checks the initial URL before subscribing, and has no caller cancellation handle.
- `src/auth/providerAuth.ts` creates OneDrive folders under `/me/drive/root/children` despite requesting `Files.ReadWrite.AppFolder`.
- `src/storage/providerRuntime.ts` erases saved configuration on any refresh failure, including temporary network failures.
- `src/storage/sync.ts` uploads object ciphertext with plaintext MIME/size metadata. It does not upload the wrapped vault configuration or encrypted manifest and cannot recover a vault after device loss.
- `src/platform/providerConfig.web.ts` stores credentials in localStorage. Native storage uses Keychain. These do not have equivalent protection.
- `src/platform/folderExport.ts` writes into app-private storage. Uninstall can remove both the vault and this extra copy.
- `src/components/ProviderMark.tsx` has several letter badges and generic symbols; these are not official provider logos.
- Existing local protocol tests establish adapter behavior against fixtures, not hosted provider compatibility or native account chooser behavior.

## What credentials mean

The developer registers HushVault once per provider. The public client ID identifies the app; it grants no access by itself. Each user approves access to their own account. Access tokens authorize requests for that user, while refresh credentials renew access. Redirects deliver an authorization response and are not storage destinations. Developer accounts do not receive users' backups through app registration.

Developer client secrets must remain on a server where required. User passwords, vault passwords, refresh tokens, and private signing keys must never be pasted into planning documents or chat. Android package names and certificate fingerprints are public registration values. Collect release signing fingerprints from Play App Signing separately from debug fingerprints.

## Provider decisions and official sources

| Provider            | Authentication and registration                                                                                                               | Storage contract                                                                                                               | Decision                                                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Drive        | Google Android AuthorizationClient, Android OAuth registration using package and SHA-1; Drive API, external consent configuration, test users | `drive.file`; persist the returned account identity and Drive folder ID; call Drive API as that account                        | First implementation wave. Native Google UI showing phone accounts; exact presentation is controlled by Play services. No shared custom browser redirect.                 |
| Dropbox             | Official Android SDK `Auth.startOAuth2PKCE`, developer app key, scoped App Folder app                                                         | SDK credential renewal; App Folder root; content read/write, metadata read/write as required by used routes, account info read | Native SDK auth handoff, possibly browser or Dropbox app. Do not promise Google's account drawer. Obtain exact SDK `db-APP_KEY` callback configuration from selected SDK. |
| OneDrive            | MSAL Android public client; Entra registration supporting personal and organizational accounts, package plus signing hash                     | Delegated `Files.ReadWrite.AppFolder`, `User.Read`; resolve `/me/drive/special/approot`, then use stable drive/item IDs        | SDK owns cache and renewal. Never create a root folder with app-folder-only permissions. Test both personal and work accounts.                                            |
| Box                 | User OAuth app; exact HTTPS callback; documented token exchange includes client secret                                                        | User-owned folder ID, account scopes, pagination, rotated refresh credentials                                                  | Separate server-auth workstream. A client ID alone does not finish this integration. Hold public availability until secure broker and hosted verification pass.           |
| Nextcloud           | Server URL then Login Flow v2 browser approval; poll returns server/loginName/appPassword                                                     | User's WebDAV directory, validated server origin                                                                               | Add as an approachable consumer/server option. No central client registration.                                                                                            |
| WebDAV              | User endpoint, username and scoped app password                                                                                               | User-selected directory; PROPFIND/GET/PUT/MKCOL/DELETE                                                                         | Advanced configuration, HTTPS required by default.                                                                                                                        |
| Hetzner Storage Box | Enable WebDAV in account console, assigned hostname and subaccount credentials                                                                | Assigned HTTPS WebDAV location                                                                                                 | Named WebDAV preset with help link. Do not invent quota values.                                                                                                           |
| Amazon S3           | User bucket-scoped IAM/temporary credentials, region, bucket; session token supported                                                         | S3 object namespace, SigV4, pagination/multipart                                                                               | Advanced option. No universal AWS consumer OAuth button. Never use developer root keys for all users.                                                                     |
| Cloudflare R2       | User creates R2 S3 credentials in dashboard, account endpoint and bucket                                                                      | Region `auto`; S3 subset                                                                                                       | Advanced preset, dashboard-only credential setup. Jurisdiction-specific endpoints may differ.                                                                             |
| Backblaze B2        | User creates scoped application key, key ID, bucket and exact endpoint/region                                                                 | S3-compatible API; master app key unsupported                                                                                  | Advanced preset. Do not request ListBuckets unless the chosen operation needs it.                                                                                         |
| Wasabi              | User access key set, bucket and matching regional service endpoint                                                                            | S3-compatible API                                                                                                              | Advanced preset; never guess the bucket region.                                                                                                                           |
| MinIO / custom S3   | Server endpoint, region, bucket, scoped access credentials or externally issued STS credentials                                               | Explicit path/virtual-host addressing; SigV4                                                                                   | Advanced preset. Server-specific SSO is outside this generic form.                                                                                                        |
| Folder / USB / SD   | Android Storage Access Framework directory picker with persisted grant                                                                        | `content://` tree URI and ContentResolver streams                                                                              | Independent local backup destination. Installed document providers vary in directory/write support.                                                                       |

Primary references:

1. Google native authorization: https://developers.google.com/android/reference/com/google/android/gms/auth/api/identity/AuthorizationClient
2. Google account prompt and account pinning: https://developers.google.com/android/reference/com/google/android/gms/auth/api/identity/AuthorizationRequest.Builder
3. Google registration fingerprints: https://developers.google.com/android/guides/client-auth
4. Google scope and verification categories: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
5. Google consent setup: https://developers.google.com/workspace/guides/configure-oauth-consent
6. Google API enablement: https://developers.google.com/workspace/guides/enable-apis
7. Google OAuth platform rules: https://developers.google.com/identity/protocols/oauth2/policies
8. Dropbox OAuth and registration: https://developers.dropbox.com/oauth-guide
9. Dropbox Android implementation source: https://github.com/dropbox/dropbox-sdk-java
10. Dropbox Android PKCE example: https://github.com/dropbox/dropbox-sdk-java/blob/main/examples/android/src/main/java/com/dropbox/core/examples/android/internal/api/DropboxOAuthUtil.kt
11. Microsoft platform registration: https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri
12. Microsoft app folder: https://learn.microsoft.com/en-us/graph/onedrive-sharepoint-appfolder
13. Microsoft Android SDK: https://learn.microsoft.com/en-us/entra/msal/android/
14. Box registration and HTTPS redirect: https://developer.box.com/guides/authentication/oauth2/oauth2-setup
15. Box token exchange: https://developer.box.com/reference/post-oauth2-token
16. Box single-use refresh-token rotation: https://developer.box.com/guides/authentication/tokens/refresh
17. Nextcloud Login Flow v2: https://docs.nextcloud.com/server/latest/developer_manual/client_apis/LoginFlow/index.html
18. Hetzner WebDAV: https://docs.hetzner.com/storage/storage-box/access/access-webdav/
19. S3 multipart operations: https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html
20. R2 credentials: https://developers.cloudflare.com/r2/api/tokens/
21. R2 S3 differences: https://developers.cloudflare.com/r2/api/s3/api/
22. B2 scoped credentials: https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys
23. Wasabi endpoints: https://docs.wasabi.com/docs/service-urls-for-wasabis-storage-regions
24. Wasabi credentials: https://docs.wasabi.com/docs/access-keys-1
25. MinIO STS: https://docs.min.io/aistor/developers/security-token-service/
26. Android folder access: https://developer.android.com/training/data-storage/shared/documents-files

## Additional providers without unsupported promises

The first release catalog covers the destinations above. ownCloud and compatible NAS servers can use generic WebDAV after live compatibility testing; do not label generic connectivity as a certified provider integration. Other S3 vendors can use the custom endpoint form after passing the same contract suite.

pCloud, MEGA, Proton Drive, and iCloud Drive are research candidates, not enabled integrations. Their auth, encryption, SDK licensing, public API support and account restrictions need separate feasibility packets. CloudKit is not proof of arbitrary iCloud Drive access from Android: https://developer.apple.com/documentation/cloudkit. Do not scrape account websites or ask for primary passwords to manufacture support. A future provider is admitted only after official API evidence, approved scopes, cancellation/renewal behavior and an actual encrypted upload/download/restore pass.

## Developer setup handoff

### Google first

1. Sign into Google Cloud with the account that will own HushVault's registration; a dedicated Gmail address is optional.
2. Create/select HushVault project and enable Google Drive API.
3. Configure Google Auth Platform Branding, External audience, developer contact, test users and Data Access with `drive.file`.
4. Create Android client for the verified current application ID `com.hushvault` and the debug SHA-1 from the actual signing configuration. The implementer obtains the fingerprint with `./gradlew :app:signingReport` when builds/tools are authorized.
5. Record project ID, Android client ID and public fingerprint in the developer setup document. Native AuthorizationClient without server offline access does not need a web client secret. Add a web client only for a separately designed web/server flow.
6. Before Play release, register the Play app-signing certificate and resolve branding/privacy-policy requirements. `drive.file` is non-sensitive; do not equate it to restricted-scope security assessment requirements.

### Remaining accounts

- Dropbox: App Console -> Create app -> Scoped access -> App folder -> HushVault name -> Permissions -> only required routes -> App key. SDK callback must match the selected SDK configuration. Production approval is a distinct release gate.
- Microsoft: Entra -> App registrations -> HushVault -> personal plus organizational audience -> Android platform -> package/signature hash -> save generated MSAL config. Use delegated permissions. Tenant policy can still block a work account.
- Box: Developer Console -> User OAuth app -> client ID/scopes -> approved HTTPS broker callback. Store secret only in server secret manager. Deployment/domain ownership is an external prerequisite, not an implied authorization to deploy.
- Nextcloud/WebDAV/Hetzner: users provide their server or directory; credentials are obtained through Login Flow v2 or scoped server passwords.
- S3 vendors: users configure their own buckets and scoped keys in vendor consoles. Keep this behind Advanced storage. Vendor storage charges belong to that user's provider account; never display guessed pricing.

## Remaining evidence to collect during implementation

Pin SDK versions and licenses from official release repositories after confirming compatibility with this app's Gradle, Kotlin, minSdk and React Native setup. Record the selected version and artifact checksum. Google chooser tests must cover zero, one and multiple accounts. Capture actual provider permission screens. Box broker deployment and real account access are explicit external gates. No document here represents those gates as passed.
