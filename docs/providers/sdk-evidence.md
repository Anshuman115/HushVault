# HushVault provider SDK evidence

Evidence checked 2026-09-16. The research specification is dated 2026-09-15. This document records official-source evidence only. It does not add dependencies, register provider applications, collect signing fingerprints, or claim native/build verification.

## Local compatibility baseline

Verified from the current checkout:

| Item                                 | Current value                                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Android namespace and application ID | `com.hushvault`                                                                                |
| `minSdkVersion`                      | `24`                                                                                           |
| `compileSdkVersion`                  | `36`                                                                                           |
| `targetSdkVersion`                   | `36`                                                                                           |
| Kotlin plugin                        | `2.1.20`                                                                                       |
| Gradle wrapper                       | `8.14.3`                                                                                       |
| AndroidX                             | enabled                                                                                        |
| Provider dependencies                | none currently declared                                                                        |
| Current app callback                 | `hushvault://oauth/callback` in TypeScript, with a generic `hushvault://oauth` manifest filter |

The generic callback is not evidence for any provider SDK callback. Provider-specific native callbacks below replace it for the relevant provider. The current checkout has no provider client IDs, app keys, signature hashes, or secrets.

## Evidence contract

Each provider entry must identify an exact candidate version, official release and license evidence, the local compatibility result, the native callback/result path, the account identity API, and any registration values that remain blocked. A source statement is marked as a gate when the current checkout does not prove it is usable.

## Google Drive

Status: candidate documented, release-resolution gate open.

### Version and compatibility

Candidate coordinate:

```text
com.google.android.gms:play-services-auth:22.0.0
```

The [official Google Play services setup page](https://developers.google.com/android/guides/setup) currently shows `play-services-auth:22.0.0`. The [official release notes](https://developers.google.com/android/guides/releases) checked for this task list `play-services-auth` 21.5.0 and 21.4.0, but do not expose the same 22.0.0 release entry. The native integration task must resolve and verify the exact 22.0.0 artifact and API surface. Do not silently substitute another version.

Google's setup guidance supports Google Play services on Android API 24 and above, which aligns with this app's `minSdkVersion 24`. The local compile SDK is 36. Google does not state a Kotlin or Gradle minimum on the checked setup page. No compile was run here.

Google Play services are governed by the [Google Mobile Developer Services Terms](https://developers.google.com/mobile/terms) and [Google APIs Terms of Service](https://developers.google.com/terms). The [Android open source notices](https://developers.google.com/android/guides/opensource) are relevant for transitive notices. Do not label the Play services binary itself as Apache-licensed based only on sample code notices.

### Native account and callback contract

Use the Android [AuthorizationClient](https://developers.google.com/android/reference/com/google/android/gms/auth/api/identity/AuthorizationClient) through `Identity.getAuthorizationClient(...)` and call `authorize(AuthorizationRequest)`. Build the request with the Drive scope `https://www.googleapis.com/auth/drive.file` and use `AuthorizationRequest.Prompt.SELECT_ACCOUNT` when the user must choose an account. The [request builder](https://developers.google.com/android/reference/com/google/android/gms/auth/api/identity/AuthorizationRequest.Builder) also supports `setAccount(Account)` for a previously selected account. `SELECT_ACCOUNT` takes precedence over a supplied account.

If `authorize` returns a resolution, launch its `PendingIntent`. On return, parse the result with `getAuthorizationResultFromIntent(Intent)`. The app must handle the no-resolution and Google Play services unavailable cases documented by the client API. This flow is native account authorization and does not use `hushvault://oauth/callback` or a shared browser redirect.

For the local account key, use `AuthorizationResult.toGoogleSignInAccount()` only as the current result bridge, then persist `GoogleSignInAccount.getId()`. The [GoogleSignInAccount reference](https://developers.google.com/android/reference/com/google/android/gms/auth/api/signin/GoogleSignInAccount) marks that bridge as deprecated, but documents `getId()` as the preferred unique key. Treat `getEmail()` as a display value, not an identity key. `getIdToken()` is for a later backend validation flow and is outside this task.

### Registration values and gates

| Value                   | Status                    |
| ----------------------- | ------------------------- |
| Android package         | Verified: `com.hushvault` |
| Debug signing SHA-1     | `BLOCKED: not collected`  |
| Play App Signing SHA-1  | `BLOCKED: not collected`  |
| Google Cloud project ID | `BLOCKED: not registered` |
| Android OAuth client ID | `BLOCKED: not registered` |

The [official client-auth guidance](https://developers.google.com/android/guides/client-auth) distinguishes the signing certificate SHA-1 from the OAuth client ID. Registration and fingerprint collection belong to a later authorized setup task.

## Dropbox

Status: blocked for the current baseline.

### Version and compatibility

Candidate coordinates:

```text
com.dropbox.core:dropbox-core-sdk:7.1.1
com.dropbox.core:dropbox-android-sdk:7.1.1
```

The [official v7.1.1 README](https://raw.githubusercontent.com/dropbox/dropbox-sdk-java/v7.1.1/README.md) identifies this as the latest 7.x line, supports Java 8, and states Android 8 / API 26 or later. It is the newest Java 8-compatible line in the official repository. The same README says versions older than v7 are no longer API-server compatible after January 2026. The current [8.0.2 README](https://github.com/dropbox/dropbox-sdk-java) requires Java 21 or later.

Therefore no Dropbox SDK is proven compatible with the app's `minSdkVersion 24`. v7.1.1 is the bounded candidate for native integration, but its API 26 floor is an explicit integration gate. Do not select an older SDK to bypass that gate. The local Gradle files also do not declare a Java toolchain, and v7.1.1's README includes a Kotlin runtime note that differs from the local Kotlin plugin, so full compile compatibility remains unverified.

The SDK is [MIT licensed](https://raw.githubusercontent.com/dropbox/dropbox-sdk-java/v7.1.1/License.txt). The [official release page](https://github.com/dropbox/dropbox-sdk-java/releases/tag/v7.1.1) is the release record.

### Native account and callback contract

The v7.1.1 Android source uses `Auth.startOAuth2PKCE(context, appKey, requestConfig, scope)` with offline token access. Register the SDK's `com.dropbox.core.android.AuthActivity` as exported and `singleTask`, and use the provider callback scheme:

```xml
<data android:scheme="db-${DROPBOX_APP_KEY}" />
```

The [official v7.1.1 Auth source](https://raw.githubusercontent.com/dropbox/dropbox-sdk-java/v7.1.1/android/src/main/java/com/dropbox/core/android/Auth.kt) returns to the app activity. Read `Auth.getDbxCredential()` from `onResume()` after the activity receives the result. Read the native Dropbox account identity with `Auth.getUid()`. `DbxCredential` contains token and expiry material but does not itself expose the UID, so persist the UID separately from the credential.

The manifest must also include the official Dropbox app package query shown in the [v7.1.1 Android example manifest](https://raw.githubusercontent.com/dropbox/dropbox-sdk-java/v7.1.1/examples/android/src/main/AndroidManifest.xml). Do not route this SDK through the generic `hushvault://oauth/callback` filter.

The research-selected scopes are `account_info.read`, `files.content.read`, and `files.content.write`. For a Scoped access, App folder application, the folder root is already scoped. Do not append `/Apps/HushVault` to paths.

### Registration values and gates

| Value                            | Status                                                                |
| -------------------------------- | --------------------------------------------------------------------- |
| Dropbox app key                  | `BLOCKED: not registered`                                             |
| Dropbox app type and permissions | `BLOCKED: not registered`                                             |
| Dropbox app secret               | Not required for this client flow and must not be added to these docs |

Registration must be completed later in the [Dropbox App Console](https://www.dropbox.com/developers/apps), using Scoped access, App folder, and only the required permissions. No account setup was attempted.

## Microsoft OneDrive through MSAL

Status: candidate documented, native compile gate open.

### Version and compatibility

Exact candidate coordinate:

```text
com.microsoft.identity.client:msal:8.4.2
```

The [official MSAL Android 8.4.2 release](https://github.com/AzureAD/microsoft-authentication-library-for-android/releases/tag/v8.4.2) is the pinned release. The [official license](https://raw.githubusercontent.com/AzureAD/microsoft-authentication-library-for-android/v8.4.2/LICENSE) is MIT.

The official v8.4.2 [versions file](https://raw.githubusercontent.com/AzureAD/microsoft-authentication-library-for-android/v8.4.2/gradle/versions.gradle) records `minSdkVersion 24`, `compileSdkVersion 36`, `targetSdkVersion 35`, build tools 36.0.0, AGP/Gradle plugin 8.10.0, and Kotlin 1.8.0. The local app matches minSdk 24 and compile SDK 36, but uses target SDK 36, Kotlin 2.1.20, and Gradle wrapper 8.14.3. AndroidX is enabled locally. These differences are an explicit native compile gate. No build was run.

### Native account and callback contract

Register the Android redirect generated from the package and signature hash. In `auth_config.json`, the syntax is:

```text
msauth://com.hushvault/<URL_ENCODED_SIGNATURE_HASH>
```

The manifest `BrowserTabActivity` callback uses the same package and the unencoded hash in the path:

```xml
<data
    android:scheme="msauth"
    android:host="com.hushvault"
    android:path="/<UNENCODED_SIGNATURE_HASH>" />
```

The [official redirect URI guidance](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri) requires the Android package and signing hash. The [MSAL Android integration guide](https://learn.microsoft.com/en-us/entra/msal/android/) documents the exported `BrowserTabActivity` configuration. Do not use `hushvault://oauth/callback` for MSAL.

Use multiple-account MSAL mode for personal and organization accounts. `getAccounts(callback)` lists available accounts, and interactive `acquireToken(AcquireTokenParameters)` reports `onSuccess`, `onError`, and `onCancel`. The [official `IAccount` API](https://github.com/AzureAD/microsoft-authentication-library-for-android/blob/dev/msal/src/main/java/com/microsoft/identity/client/IAccount.java) defines `IAccount.getId()` as the account ID. Treat it as an opaque stable identifier. Use `getUsername()` only as a display value. The account overview also says not to parse account IDs.

The research-selected delegated scopes are `Files.ReadWrite.AppFolder` and `User.Read`. Later OneDrive integration must resolve the App Folder with `/me/drive/special/approot`, as documented by [Microsoft Graph](https://learn.microsoft.com/en-us/graph/onedrive-sharepoint-appfolder), rather than assuming a root children path.

### Registration values and gates

| Value                       | Status                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| Entra application client ID | `BLOCKED: not registered`                                                                        |
| Android package             | Verified: `com.hushvault`                                                                        |
| MSAL Android signature hash | `BLOCKED: not collected`                                                                         |
| Audience                    | Proposed from the research spec: personal plus organization accounts; registration not performed |

The MSAL Android signature hash is not the Google OAuth SHA-1 field. The same signing certificate is involved, but MSAL requires its Android redirect signature-hash representation, encoded in the config URI and unencoded in the manifest path. Never invent either value.

## Explicit integration gates

1. Google: verify that `play-services-auth:22.0.0` resolves and matches the current AuthorizationClient API. The setup page and release notes expose different version evidence.
2. Dropbox: v7.1.1 is the bounded current Java 8 candidate, but its official Android floor is API 26 while this app is minSdk 24. No compatible version is established.
3. Dropbox: reconcile the SDK Kotlin runtime note with the local Kotlin 2.1.20 toolchain during native integration.
4. MSAL: compile with the local Kotlin 2.1.20, target 36, and Gradle wrapper 8.14.3 against the v8.4.2 release assumptions. This document does not claim that compatibility.
5. Register provider applications and collect actual IDs and signing hashes. Until then, all registration placeholders are blocked.
6. Native integration tasks must verify real callback routing, chooser/account behavior, token results, and provider API calls. None were performed for Task 1.
