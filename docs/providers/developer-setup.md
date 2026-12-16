# HushVault provider developer setup

This is a registration handoff for later native integration. It is not an account setup record. Missing values remain blocked and must not be replaced with sample values.

## Verified local values

| Value                              | Status                                         |
| ---------------------------------- | ---------------------------------------------- |
| Android package and application ID | `com.hushvault`                                |
| min SDK                            | `24`                                           |
| compile SDK                        | `36`                                           |
| target SDK                         | `36`                                           |
| Kotlin plugin                      | `2.1.20`                                       |
| Gradle wrapper                     | `8.14.3`                                       |
| Google Android client ID           | `BLOCKED: not registered`                      |
| Google debug signing SHA-1         | `BLOCKED: not collected`                       |
| Google Play signing SHA-1          | `BLOCKED: not collected`                       |
| Dropbox app key                    | `BLOCKED: not registered`                      |
| MSAL client ID                     | `BLOCKED: not registered`                      |
| MSAL Android signature hash        | `BLOCKED: not collected`                       |
| Secrets                            | Never store in this document or source control |

The current generic callback is `hushvault://oauth/callback`. It is not a provider SDK callback and must not be reused for the native Google, Dropbox, or MSAL flows.

## Google Drive handoff

1. In the [Google Cloud Console](https://console.cloud.google.com/), create or select the project for HushVault.
2. Enable the [Google Drive API](https://developers.google.com/workspace/guides/enable-apis).
3. Configure the OAuth consent screen with the app's support and branding information, and use the least-privileged Drive scope, `https://www.googleapis.com/auth/drive.file`, as described by [Google's API-specific auth guidance](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
4. Create an Android OAuth client for package `com.hushvault` and the actual debug signing SHA-1. Keep the Play App Signing SHA-1 separate for release distribution. The [official client-auth guide](https://developers.google.com/android/guides/client-auth) explains the fingerprints.
5. Record the project ID and Android client ID only after registration. Do not add a client secret to the Android app.

Native wiring must use [AuthorizationClient](https://developers.google.com/android/reference/com/google/android/gms/auth/api/identity/AuthorizationClient) and the exact candidate `com.google.android.gms:play-services-auth:22.0.0`. Request `drive.file`, use `SELECT_ACCOUNT` for the account chooser, launch the returned `PendingIntent`, and parse `getAuthorizationResultFromIntent(Intent)`. Persist the `GoogleSignInAccount.getId()` value as the local account key. The exact artifact remains a release-resolution gate because the checked setup and release pages do not expose the same version evidence.

## Dropbox handoff

1. Open the [Dropbox App Console](https://www.dropbox.com/developers/apps).
2. Create a Scoped access app with App folder access.
3. Enable only the permissions needed for account information and content read/write.
4. Record the generated app key after registration. Do not put an app secret in the mobile app or this document.

The bounded SDK candidate is `com.dropbox.core:dropbox-core-sdk:7.1.1` plus `com.dropbox.core:dropbox-android-sdk:7.1.1`. The [official v7.1.1 README](https://raw.githubusercontent.com/dropbox/dropbox-sdk-java/v7.1.1/README.md) says Android API 26 or later. Because this app is minSdk 24, native integration must resolve that compatibility gate or establish a currently supported official alternative. Older SDK selection is not an approved workaround.

Native wiring must register `com.dropbox.core.android.AuthActivity` with the SDK callback scheme `db-${DROPBOX_APP_KEY}`, include the Dropbox package query, call `Auth.startOAuth2PKCE(...)`, and read `Auth.getDbxCredential()` plus `Auth.getUid()` from `onResume()`. The SDK callback is not `hushvault://oauth/callback`. App Folder paths are relative to the scoped folder root, so do not add `/Apps/HushVault`.

## Microsoft OneDrive handoff

1. In [Microsoft Entra app registrations](https://entra.microsoft.com/), register a public client for HushVault.
2. Configure the audience for personal Microsoft accounts plus organization accounts, according to the final product decision.
3. Add an Android platform using package `com.hushvault` and the actual MSAL signing hash.
4. Generate the MSAL configuration and record the client ID only after registration. The signature hash is still blocked until collected from the actual signing configuration.

For the exact candidate `com.microsoft.identity.client:msal:8.4.2`, the config redirect syntax is:

```text
msauth://com.hushvault/<URL_ENCODED_SIGNATURE_HASH>
```

The manifest `BrowserTabActivity` path uses the unencoded hash:

```xml
<data
    android:scheme="msauth"
    android:host="com.hushvault"
    android:path="/<UNENCODED_SIGNATURE_HASH>" />
```

This is an MSAL redirect signature hash, not a Google OAuth SHA-1 field. The same signing certificate may be the source, but the registration representation and callback contract differ. Use multiple-account mode, `getAccounts(callback)`, and `IAccount.getId()` as the opaque account identity. Use `getUsername()` only as a display label. Request `Files.ReadWrite.AppFolder` and `User.Read`; later Graph integration must resolve `/me/drive/special/approot`.

The official v8.4.2 source pins min SDK 24 and compile SDK 36, matching the local baseline. It also records Kotlin 1.8.0, target SDK 35, and AGP/Gradle plugin 8.10.0, which differ from the local Kotlin 2.1.20, target 36, and wrapper 8.14.3. Full compatibility is an explicit native integration gate and was not compiled here.

## Task boundary

This task did not log into provider consoles, register applications, collect fingerprints, install packages, resolve dependencies, run builds, use a device, or operate an account. Those steps belong to later authorized native integration tasks.

Official release and license references are collected in [sdk-evidence.md](sdk-evidence.md).
