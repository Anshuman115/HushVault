# HushVault Provider Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace developer-style token entry with a consumer-friendly OAuth provider hub and add OneDrive, Box, and branded S3-compatible storage choices while preserving local-first encryption.

**Architecture:** Keep `StorageProvider` as the only sync contract. Add a typed provider registry, a small PKCE OAuth core, platform-specific browser callback adapters, refreshable provider credentials, and protocol adapters for OneDrive and Box. The provider screen consumes registry definitions instead of branching on every provider name.

**Tech Stack:** React Native 0.81.4, TypeScript, React Navigation, Android deep links, Android Keychain, browser `localStorage` for development, Jest, real local HTTP protocol-shaped test servers, Gradle debug build, and ADB device verification.

**Spec:** `docs/superpowers/specs/2026-09-15-hushvault-provider-hub-design.md`

## Global Constraints

- HushVault stores encrypted media only and never sends plaintext to a provider.
- Consumer users connect a storage account through the provider's browser consent screen.
- No client secret is shipped in the app.
- Legacy access-token configurations remain parseable for migration and automated connector tests.
- All native credentials stay Keychain-backed.
- The user-facing screen no longer exposes raw access-token fields for consumer providers.
- All controls are at least 48dp and support screen-reader labels.
- Live provider sign-in remains conditional on supplied provider client IDs and callback registrations.
- Never log tokens, include credentials in accessibility labels, echo request headers, or store credentials in the vault manifest.
- Preserve the existing dirty worktree and modify only files required by this plan.

---

### Task 1: Add the PKCE OAuth core

**Files:**

- Create: `src/auth/oauth.ts`
- Test: `__tests__/oauth.test.ts`

**Interfaces:**

- Produces `OAuthProviderId`, `OAuthClientConfig`, `OAuthTokens`, `PkceRequest`, `createPkceRequest`, `buildAuthorizationUrl`, `parseOAuthCallback`, `exchangeOAuthCode`, `tokenNeedsRefresh`, and `refreshOAuthToken` for later auth and UI tasks.
- Consumes `secureRandomBytes`, `bytesToBase64`, `textToBytes`, and the platform `fetch` implementation.

- [ ] **Step 1: Write the failing tests for PKCE and callback validation**

```ts
import {
  buildAuthorizationUrl,
  createPkceRequest,
  parseOAuthCallback,
  tokenNeedsRefresh,
} from '../src/auth/oauth';

const randomBytes = (length: number) => new Uint8Array(length).fill(7);
const client = {
  providerId: 'dropbox' as const,
  authorizationEndpoint: 'https://auth.example/authorize',
  tokenEndpoint: 'https://auth.example/token',
  clientId: 'public-client',
  redirectUri: 'hushvault://oauth/callback',
  scopes: ['files.content.write'],
  tokenAuthStyle: 'body' as const,
};

test('creates a URL-safe PKCE request and encodes all authorization inputs', async () => {
  const request = await createPkceRequest(randomBytes);
  const url = new URL(buildAuthorizationUrl(client, request));
  expect(url.searchParams.get('state')).toBe(request.state);
  expect(url.searchParams.get('code_challenge')).toBe(request.challenge);
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('redirect_uri')).toBe(client.redirectUri);
});

test('rejects a callback with a different state', () => {
  expect(() =>
    parseOAuthCallback(
      'hushvault://oauth/callback?code=abc&state=wrong',
      'expected',
    ),
  ).toThrow('OAuth state validation failed');
});

test('refreshes tokens before their expiry window', () => {
  expect(
    tokenNeedsRefresh({ accessToken: 'a', expiresAt: 120_000 }, 100_000),
  ).toBe(true);
  expect(
    tokenNeedsRefresh({ accessToken: 'a', expiresAt: 600_000 }, 100_000),
  ).toBe(false);
});
```

- [ ] **Step 2: Run the focused test and verify the expected missing-module failure**

Run: `npm test -- --runInBand --silent __tests__/oauth.test.ts`

Expected: FAIL because `src/auth/oauth.ts` does not exist yet.

- [ ] **Step 3: Implement the smallest OAuth core**

Implement these signatures:

```ts
export type OAuthProviderId = 'google-drive' | 'dropbox' | 'onedrive' | 'box';
export type OAuthClientConfig = {
  providerId: OAuthProviderId;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
  tokenAuthStyle: 'body' | 'basic';
};
export type OAuthTokens = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  accountLabel?: string;
};
export type PkceRequest = {
  state: string;
  verifier: string;
  challenge: string;
};
export async function createPkceRequest(
  randomBytes?: RandomBytes,
): Promise<PkceRequest>;
export function buildAuthorizationUrl(
  client: OAuthClientConfig,
  request: PkceRequest,
): string;
export function parseOAuthCallback(
  url: string,
  expectedState: string,
): { code: string; state: string };
export async function exchangeOAuthCode(
  client: OAuthClientConfig,
  request: PkceRequest,
  code: string,
  fetchImpl?: typeof fetch,
): Promise<OAuthTokens>;
export function tokenNeedsRefresh(tokens: OAuthTokens, now?: number): boolean;
export async function refreshOAuthToken(
  client: OAuthClientConfig,
  tokens: OAuthTokens,
  fetchImpl?: typeof fetch,
): Promise<OAuthTokens>;
```

Use SHA-256 and base64url encoding for the challenge. Reject missing code, missing access token, non-OK token responses, and refresh responses without an access token. Use a five-minute refresh margin and retain the prior refresh token when the provider omits a replacement.

- [ ] **Step 4: Run the focused test and refactor only after green**

Run: `npm test -- --runInBand --silent __tests__/oauth.test.ts`

Expected: PASS with three tests.

- [ ] **Step 5: Commit the OAuth core**

```bash
git add __tests__/oauth.test.ts src/auth/oauth.ts
git commit -m "feat: add PKCE OAuth core"
```

### Task 2: Add typed provider configuration and provider registry

**Files:**

- Modify: `src/domain/providerConfig.ts`
- Create: `src/storage/providerRegistry.ts`
- Test: `__tests__/provider-config.test.ts`
- Test: `__tests__/provider-registry.test.ts`

**Interfaces:**

- Produces `S3PresetId`, `OAuthStorageCredentials`, `ProviderId`, `ProviderDefinition`, `S3_PRESETS`, `PROVIDER_DEFINITIONS`, `providerDefinition`, and `providerLabel`.
- Consumes the existing WebDAV, Google Drive, Dropbox, and S3 config shapes without invalidating current serialized data.

- [ ] **Step 1: Extend config tests before changing the union**

Add tests that round-trip OAuth metadata, OneDrive, Box, and an S3 preset, plus a legacy Google Drive token config:

```ts
it('round trips refreshable consumer credentials', () => {
  const config: ProviderConfig = {
    type: 'onedrive',
    onedrive: {
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 4_000_000,
      accountLabel: 'person@example.com',
      rootPath: 'HushVault',
    },
  };
  expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(config);
});

it('round trips an S3 preset without changing its endpoint contract', () => {
  const config: ProviderConfig = {
    type: 's3',
    s3: {
      endpoint: 'https://r2.example.com',
      bucket: 'hushvault',
      region: 'auto',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      preset: 'cloudflare-r2',
    },
  };
  expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(config);
});
```

Add registry assertions that the consumer list contains Google Drive, Dropbox, OneDrive, and Box, and the advanced list contains WebDAV, Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, and MinIO or custom S3.

- [ ] **Step 2: Run the focused tests and verify they fail for missing union members and registry exports**

Run: `npm test -- --runInBand --silent __tests__/provider-config.test.ts __tests__/provider-registry.test.ts`

Expected: FAIL with TypeScript or module errors for the new config fields and registry.

- [ ] **Step 3: Implement backward-compatible config parsing and serialization**

Add these shapes:

```ts
export type OAuthStorageCredentials = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  accountLabel?: string;
};
export type OneDriveProviderConfig = OAuthStorageCredentials & {
  rootPath: string;
  apiBase?: string;
};
export type BoxProviderConfig = OAuthStorageCredentials & {
  folderId: string;
  apiBase?: string;
  uploadBase?: string;
};
export type S3PresetId =
  | 'amazon-s3'
  | 'cloudflare-r2'
  | 'backblaze-b2'
  | 'wasabi'
  | 'minio-custom';
```

Extend Google Drive and Dropbox with optional refresh metadata, add OneDrive and Box union members, and add optional `preset` to S3. Parse old configs exactly as before. Invalid or incomplete values still return `{ type: 'none' }`.

Create `src/storage/providerRegistry.ts` with definitions containing `id`, `label`, `group`, `description`, `authMode`, and `mark`. Map S3 presets to endpoint placeholders and region defaults without placing secrets in the registry.

- [ ] **Step 4: Run both focused tests and the existing config suite**

Run: `npm test -- --runInBand --silent __tests__/provider-config.test.ts __tests__/provider-registry.test.ts`

Expected: PASS with the previous tests plus the new round-trip and completeness assertions.

- [ ] **Step 5: Commit the provider model**

```bash
git add __tests__/provider-config.test.ts __tests__/provider-registry.test.ts src/domain/providerConfig.ts src/storage/providerRegistry.ts
git commit -m "feat: add provider registry and credential models"
```

### Task 3: Add platform OAuth callback adapters and client configuration

**Files:**

- Create: `src/auth/oauthClients.ts`
- Create: `src/platform/oauth.ts`
- Create: `src/platform/oauth.web.ts`
- Modify: `android/app/src/main/AndroidManifest.xml`
- Test: `__tests__/oauth-platform.test.ts`

**Interfaces:**

- Produces `OAUTH_CLIENTS`, `getOAuthClient`, `OAuthPlatformError`, `openOAuthUrl`, and `waitForOAuthCallback`.
- Consumes `OAuthClientConfig` from `src/auth/oauth.ts` and Android `Linking` on native.

- [ ] **Step 1: Write failing platform and setup-state tests**

```ts
import { getOAuthClient } from '../src/auth/oauthClients';
import { OAuthPlatformError } from '../src/platform/oauth';

test('missing public client ids are reported as setup-required', () => {
  expect(() => getOAuthClient('google-drive')).toThrow(
    'Sign-in setup is not available in this build',
  );
});

test('platform errors do not expose callback or token values', () => {
  const error = new OAuthPlatformError('OAuth sign-in was cancelled');
  expect(error.message).not.toContain('access');
  expect(error.message).not.toContain('state=');
});
```

- [ ] **Step 2: Run the focused tests and verify missing modules fail**

Run: `npm test -- --runInBand --silent __tests__/oauth-platform.test.ts`

Expected: FAIL because the client and platform modules do not exist.

- [ ] **Step 3: Implement the client table and native/web adapters**

Configure the four official endpoints and scopes in `src/auth/oauthClients.ts`. Set `clientId` to an empty string until the app registrations are supplied. `getOAuthClient` throws the exact setup-required error when the selected client ID is empty.

The native adapter opens the authorization URL with `Linking.openURL`, subscribes to `Linking.addEventListener('url', ...)`, resolves the first matching `hushvault://oauth/callback` URL, rejects provider errors and cancellation, and always removes its listener. The web adapter throws `OAuthPlatformError('Browser OAuth needs an HTTPS callback configuration')` when no callback is configured. Neither adapter logs the URL.

Add this Android intent filter inside the existing exported activity:

```xml
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="hushvault" android:host="oauth" />
</intent-filter>
```

- [ ] **Step 4: Run focused tests, typecheck, and verify the manifest diff**

Run: `npm test -- --runInBand --silent __tests__/oauth-platform.test.ts`

Expected: PASS.

Run: `npm run typecheck`

Expected: PASS.

Inspect: `git diff -- android/app/src/main/AndroidManifest.xml`

Expected: only the callback intent filter is added.

- [ ] **Step 5: Commit the callback boundary**

```bash
git add __tests__/oauth-platform.test.ts src/auth/oauthClients.ts src/platform/oauth.ts src/platform/oauth.web.ts android/app/src/main/AndroidManifest.xml
git commit -m "feat: add Android OAuth callback boundary"
```

### Task 4: Add OneDrive and Box storage adapters

**Files:**

- Modify: `src/storage/connectors.ts`
- Create: `__tests__/onedrive-storage.test.ts`
- Create: `__tests__/box-storage.test.ts`
- Modify: `__tests__/connector-boundaries.test.ts`

**Interfaces:**

- Produces `OneDriveStorage` and `BoxStorage`, each implementing all six `StorageProvider` methods with bearer authentication and test-only base URL overrides.
- Consumes `OneDriveProviderConfig`, `BoxProviderConfig`, and the existing `StorageMetadata` contract.

- [ ] **Step 1: Write real local HTTP server tests before implementation**

Create one in-memory HTTP server per provider that validates the bearer token and models folder listing, object upload, content download, metadata sidecar upload, object deletion, and metadata deletion. Add tests with these names and assertions:

```ts
it('uploads, lists, downloads, updates metadata, and deletes OneDrive objects', async () => {
  const storage = new OneDriveStorage({
    accessToken: 'test-access-token',
    rootPath: 'HushVault',
    apiBase: server.url,
  });
  await storage.upload('object-1', new Uint8Array([4, 5, 6]), {
    mimeType: 'image/jpeg',
    size: '3',
  });
  expect(await storage.list()).toEqual(['object-1']);
  expect(await storage.download('object-1')).toEqual(new Uint8Array([4, 5, 6]));
  expect(await storage.getMetadata('object-1')).toEqual({
    mimeType: 'image/jpeg',
    size: '3',
  });
  await storage.delete('object-1');
  expect(await storage.list()).toEqual([]);
});

it('rejects a bad Box token without reporting a ready connection', async () => {
  const storage = new BoxStorage({
    accessToken: 'wrong-token',
    folderId: '0',
    apiBase: server.url,
    uploadBase: server.url,
  });
  await expect(storage.list()).rejects.toThrow(
    'Box rejected the configured access token',
  );
});
```

Add both unconfigured adapters to `connector-boundaries.test.ts` and assert that `list()` rejects with `ConnectorNotReadyError`.

- [ ] **Step 2: Run the new tests and verify the expected missing-class failures**

Run: `npm test -- --runInBand --silent __tests__/onedrive-storage.test.ts __tests__/box-storage.test.ts __tests__/connector-boundaries.test.ts`

Expected: FAIL because the adapters do not exist yet.

- [ ] **Step 3: Implement `OneDriveStorage`**

Use Microsoft Graph app-folder paths under `rootPath`. Upload encrypted bytes with `PUT /me/drive/root:/{rootPath}/{id}:/content`, download with the returned item ID, list with `GET /me/drive/root:/{rootPath}:/children`, and use `<id>.meta.json` for metadata. Treat 401 and 403 as credential errors, 404 downloads as missing objects, and 404 deletes as already deleted. Keep test-only `apiBase` optional and default to `https://graph.microsoft.com/v1.0`.

- [ ] **Step 4: Implement `BoxStorage`**

Use `GET /folders/{folderId}/items` for listing, multipart `POST /files/content` with `parent_id` for upload, `GET /files/{id}/content` for download, `DELETE /files/{id}` for deletion, and a `<id>.meta.json` companion object. Keep test-only `apiBase` and `uploadBase` overrides and default to Box's content and API endpoints. Map 401 to `Box rejected the configured access token`.

- [ ] **Step 5: Run the adapter tests and the existing connector suite**

Run: `npm test -- --runInBand --silent __tests__/onedrive-storage.test.ts __tests__/box-storage.test.ts __tests__/connector-boundaries.test.ts __tests__/webdav-storage.test.ts __tests__/google-drive-storage.test.ts __tests__/dropbox-storage.test.ts __tests__/s3-storage.test.ts`

Expected: PASS with all existing and new protocol tests.

- [ ] **Step 6: Commit the new adapters**

```bash
git add src/storage/connectors.ts __tests__/onedrive-storage.test.ts __tests__/box-storage.test.ts __tests__/connector-boundaries.test.ts
git commit -m "feat: add OneDrive and Box storage adapters"
```

### Task 5: Connect OAuth credentials to storage runtime and sync

**Files:**

- Create: `src/auth/providerAuth.ts`
- Create: `src/storage/providerRuntime.ts`
- Modify: `src/storage/connectors.ts`
- Modify: `src/screens/SettingsScreen.tsx`
- Test: `__tests__/provider-auth.test.ts`
- Test: `__tests__/provider-runtime.test.ts`

**Interfaces:**

- Produces `connectOAuthProvider`, `disconnectProvider`, `resolveProviderForSync`, and `ResolvedStorageProvider`.
- Consumes `getOAuthClient`, `createPkceRequest`, `openOAuthUrl`, `waitForOAuthCallback`, provider config persistence, and all storage adapters.

- [ ] **Step 1: Write failing tests for setup-required, disconnect, and refresh behavior**

```ts
test('does not start OAuth when a client id is not configured', async () => {
  await expect(connectOAuthProvider('google-drive')).rejects.toThrow(
    'Sign-in setup is not available in this build',
  );
});

test('disconnect removes stored provider credentials without deleting remote data', async () => {
  await saveProviderConfig({
    type: 'dropbox',
    dropbox: { accessToken: 'a', refreshToken: 'r' },
  });
  await disconnectProvider();
  await expect(loadProviderConfig()).resolves.toEqual({ type: 'none' });
});

test('runtime refreshes an expired token and persists the replacement', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  const resolved = await resolveProviderForSync(config, {
    now: 100_000,
    refresh: async () => ({
      accessToken: 'new',
      refreshToken: 'refresh',
      expiresAt: 500_000,
    }),
  });
  expect(resolved.label).toBe('Dropbox');
  expect(await loadProviderConfig()).toMatchObject({
    type: 'dropbox',
    dropbox: { accessToken: 'new' },
  });
});
```

- [ ] **Step 2: Run focused tests and verify they fail for missing runtime functions**

Run: `npm test -- --runInBand --silent __tests__/provider-auth.test.ts __tests__/provider-runtime.test.ts`

Expected: FAIL because the new auth and runtime modules do not exist.

- [ ] **Step 3: Implement OAuth connect and disconnect**

`connectOAuthProvider` must get the client, generate PKCE, open the provider URL, wait for one callback, validate state, exchange the code, fetch a safe account label where the provider supports it, create or select a `HushVault` root, and save only after all steps succeed. Use provider-specific scopes from `oauthClients.ts`. `disconnectProvider` saves `{ type: 'none' }` and leaves remote objects untouched.

- [ ] **Step 4: Implement refresh-aware provider resolution**

`resolveProviderForSync(config, options?)` returns `{ provider: StorageProvider; label: string }`. When an OAuth config is within five minutes of expiry, refresh it with the matching client and persist the new token before constructing the adapter. On refresh failure, clear only the provider config and throw `Reconnect <provider>` without exposing response text. Map every config type through the registry, including S3 presets and the new adapters.

- [ ] **Step 5: Update Settings sync to use the runtime resolver**

Replace the local `providerFor` branch in `SettingsScreen.tsx` with `resolveProviderForSync(await loadProviderConfig())`. Preserve current alert wording for no provider, success counts, partial failure counts, and provider errors. Add `Disconnect` support through the provider screen, not through sync.

- [ ] **Step 6: Run focused and full storage tests**

Run: `npm test -- --runInBand --silent __tests__/provider-auth.test.ts __tests__/provider-runtime.test.ts __tests__/sync.test.ts __tests__/provider-config.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit runtime integration**

```bash
git add src/auth/providerAuth.ts src/storage/providerRuntime.ts src/storage/connectors.ts src/screens/SettingsScreen.tsx __tests__/provider-auth.test.ts __tests__/provider-runtime.test.ts
git commit -m "feat: connect OAuth credentials to encrypted sync"
```

### Task 6: Revamp the provider screen and provider marks

**Files:**

- Modify: `src/screens/ProviderSetupScreen.tsx`
- Modify: `src/components/ProviderMark.tsx`
- Modify: `src/theme.ts`
- Modify: `__tests__/hushvault-settings-ui.test.tsx`
- Create: `__tests__/provider-setup-ui.test.tsx`

**Interfaces:**

- Consumes `PROVIDER_DEFINITIONS`, `connectOAuthProvider`, `disconnectProvider`, `saveProviderConfig`, and `loadProviderConfig`.
- Produces the responsive consumer and advanced provider UI with accessible connection states and no consumer raw-token fields.

- [ ] **Step 1: Add failing UI assertions before changing the screen**

```tsx
function renderProviderSetup() {
  return ReactTestRenderer.create(
    <SafeAreaInsetsContext.Provider
      value={{ top: 24, right: 0, bottom: 24, left: 0 }}
    >
      <ProviderSetupScreen
        navigation={{ goBack: jest.fn() } as never}
        route={{ key: 'ProviderSetup', name: 'ProviderSetup' }}
        session={{ vaultKey: new Uint8Array(32), repository: {} } as never}
        onLock={jest.fn()}
      />
    </SafeAreaInsetsContext.Provider>,
  );
}

test('shows consumer sign-in cards without raw access-token fields', async () => {
  const renderer = renderProviderSetup();
  expect(
    renderer.root.findByProps({ children: 'Continue with Google' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Continue with Dropbox' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Continue with OneDrive' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Continue with Box' }),
  ).toBeTruthy();
  expect(renderer.root.findAllByProps({ label: 'Access token' })).toHaveLength(
    0,
  );
});

test('shows S3 service choices and keeps on-device storage visible', async () => {
  const renderer = renderProviderSetup();
  expect(
    renderer.root.findByProps({ children: 'On device only' }),
  ).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Cloudflare R2' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Backblaze B2' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Wasabi' })).toBeTruthy();
});
```

- [ ] **Step 2: Run the focused UI tests and verify they fail against the token form**

Run: `npm test -- --runInBand --silent __tests__/provider-setup-ui.test.ts __tests__/hushvault-settings-ui.test.tsx`

Expected: FAIL because the current screen exposes token fields and has no OneDrive, Box, or S3 preset cards.

- [ ] **Step 3: Implement the registry-driven screen**

Keep `Screen`, `ArchiveLabel`, `SurfaceCard`, `Field`, `Button`, `Note`, and `ProviderMark`. Render sections from registry definitions. Consumer cards call `connectOAuthProvider`, show `Connecting`, catch setup-required and provider errors, and refresh local config after success. Connected cards show only account label and `Disconnect`, with no token value. Advanced cards show WebDAV and S3 forms. Selecting a named S3 preset fills endpoint and region defaults while keeping bucket and credential fields editable.

Use `useWindowDimensions` to render one column below 520dp and two columns at or above 520dp. Keep cards scrollable, add `accessibilityRole="button"` or `radio` as appropriate, and preserve the existing back action and no-provider behavior.

- [ ] **Step 4: Add provider marks and compact responsive styles**

Add marks for OneDrive, Box, Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO, and the encrypted folder export. Use authored vector or text marks only where no supplied raster asset is required. Keep the HushVault logo unchanged and use it in the screen header context through existing shared components.

- [ ] **Step 5: Run focused UI tests and typecheck**

Run: `npm test -- --runInBand --silent __tests__/provider-setup-ui.test.ts __tests__/hushvault-settings-ui.test.tsx __tests__/hushvault-responsive-ui.test.tsx`

Expected: PASS.

Run: `npm run typecheck`

Expected: PASS.

- [ ] **Step 6: Commit the provider UX**

```bash
git add src/screens/ProviderSetupScreen.tsx src/components/ProviderMark.tsx src/theme.ts __tests__/provider-setup-ui.test.ts __tests__/hushvault-settings-ui.test.tsx
git commit -m "feat: redesign HushVault provider setup"
```

### Task 7: Add encrypted folder export and documentation

**Files:**

- Create: `src/storage/EncryptedFolderStorage.ts`
- Modify: `src/platform/privateFileSystem.ts`
- Modify: `src/platform/privateFileSystem.web.ts`
- Create: `__tests__/encrypted-folder-storage.test.ts`
- Modify: `docs/STORAGE.md`
- Modify: `docs/TESTING.md`
- Modify: `README.md`

**Interfaces:**

- Produces an `EncryptedFolderStorage` implementation that uses a user-selected app-private or document-tree path and writes only ciphertext plus metadata sidecars.
- Consumes the existing `StorageProvider` interface and platform file APIs.

- [ ] **Step 1: Write the failing storage test**

```ts
const fakeFileSystem = {
  writes: [] as Array<[string, Uint8Array | string]>,
  async writeBytes(path: string, bytes: Uint8Array) {
    this.writes.push([path, bytes]);
  },
  async writeText(path: string, text: string) {
    this.writes.push([path, text]);
  },
  async readBytes() {
    return new Uint8Array();
  },
  async readText() {
    return '{}';
  },
  async list() {
    return [];
  },
  async remove() {},
};

test('encrypted folder storage writes ciphertext and metadata sidecars without plaintext names', async () => {
  const storage = new EncryptedFolderStorage(
    { directory: '/backup' },
    fakeFileSystem,
  );
  await storage.upload('random-object-id', new Uint8Array([9, 8, 7]), {
    mimeType: 'image/jpeg',
    size: '3',
  });
  expect(fakeFileSystem.writes).toEqual([
    ['/backup/random-object-id', new Uint8Array([9, 8, 7])],
    [
      '/backup/random-object-id.meta.json',
      '{"mimeType":"image/jpeg","size":"3"}',
    ],
  ]);
});
```

- [ ] **Step 2: Run the test and verify the missing implementation failure**

Run: `npm test -- --runInBand --silent __tests__/encrypted-folder-storage.test.ts`

Expected: FAIL because `EncryptedFolderStorage` does not exist.

- [ ] **Step 3: Implement folder storage and platform selection hooks**

Use random object IDs for filenames, write metadata as a JSON sidecar, filter metadata sidecars from `list()`, and treat missing deletes as success. Keep the platform picker boundary explicit. The web implementation reports that folder export needs a browser file-system permission instead of silently writing outside the app's configured directory.

- [ ] **Step 4: Run storage tests and update docs**

Run: `npm test -- --runInBand --silent __tests__/encrypted-folder-storage.test.ts __tests__/sync.test.ts`

Expected: PASS.

Document direct sign-in, client ID setup, provider coverage, local-first behavior, the web limitation, and the fact that live hosted-provider sign-in is not verified until registrations are installed.

- [ ] **Step 5: Commit export and docs**

```bash
git add src/storage/EncryptedFolderStorage.ts src/platform/privateFileSystem.ts src/platform/privateFileSystem.web.ts __tests__/encrypted-folder-storage.test.ts docs/STORAGE.md docs/TESTING.md README.md
git commit -m "feat: add encrypted folder backup option"
```

### Task 8: Full verification and connected-phone responsive pass

**Files:**

- Modify: `design-qa.md`
- Modify: `BUILD_STATUS.md`
- Modify: `docs/TESTING.md`

**Interfaces:**

- Consumes every previous task and the connected Samsung SM-S911B over Wi-Fi ADB.
- Produces fresh automated, build, browser, and physical-device evidence without changing the user's existing vault data.

- [ ] **Step 1: Run the full automated suite and static checks**

Run each command separately from `/Volumes/AnshumanSSD/Hobby_Projects/HushVault`:

```bash
npm test -- --runInBand --silent
npm run typecheck
npm run lint
npm run web:build
npm run scan:secrets
npm run scan:em-dash
```

Expected: every command exits 0. Record any existing build warnings without calling them failures.

- [ ] **Step 2: Build and install the Android debug app**

Run:

```bash
cd android
./gradlew :app:assembleDebug
adb devices -l
adb -s "adb-RZCW91TNXVK-EQcLaH._adb-tls-connect._tcp" install -r app/build/outputs/apk/debug/app-debug.apk
```

Expected: Gradle exits 0, the Wi-Fi device is present, and the debug APK installs without clearing app data.

- [ ] **Step 3: Capture the provider hub on the physical phone**

Open HushVault on the connected device, unlock the existing test vault with the disposable test password, navigate to Settings, open Cloud Storage, and capture the provider screen. Verify the consumer and advanced groups, logos, scrolling, back navigation, no raw consumer token field, and setup-required message when tapping an unconfigured OAuth provider. Do not enter a personal account or credential.

- [ ] **Step 4: Run the responsive accessibility pass**

Capture the same screen at normal font scale and at `font_scale=1.3`. Verify no clipped cards, hidden controls, or unreachable buttons. Restore `font_scale=1.0` before finishing. Verify the activity remains portrait and the Android Back action returns from provider setup to Settings.

- [ ] **Step 5: Record exact evidence and remaining live boundary**

Update `design-qa.md`, `BUILD_STATUS.md`, and `docs/TESTING.md` with screenshot paths, device model, commands, pass counts, and the explicit limitation that hosted OAuth success is pending client IDs and provider callback registration. Do not state that Google, Dropbox, OneDrive, or Box live sign-in succeeded unless a real provider response was observed.

- [ ] **Step 6: Run a final diff and commit only verification notes**

```bash
git diff --check
git status --short
git add design-qa.md BUILD_STATUS.md docs/TESTING.md
git commit -m "docs: record provider hub verification"
```

Expected: diff check exits 0. Existing unrelated dirty files remain untouched and are not included in the commit.
