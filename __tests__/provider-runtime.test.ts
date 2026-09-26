let mockStoredConfig: unknown = { type: 'none' };
let mockStoredConnection: unknown = null;
let mockGeneration = 0;
let mockProviderConfigQueue = Promise.resolve();
let mockAtomicWriteStarted: (() => void) | undefined;
let mockAtomicWriteGate: Promise<void> | undefined;

function mockSerialize<T>(action: () => Promise<T>): Promise<T> {
  const next = mockProviderConfigQueue.then(action, action);
  mockProviderConfigQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

jest.mock('../src/platform/providerConfig', () => ({
  loadProviderConfig: jest.fn(async () => mockStoredConfig),
  readConnection: jest.fn(async () => mockStoredConnection),
  readPendingGoogleRevoke: jest.fn(async () => null),
  saveProviderConfig: jest.fn((config: unknown) =>
    mockSerialize(async () => {
      mockStoredConfig = config;
      mockGeneration += 1;
    }),
  ),
  saveProviderConfigIfCurrent: jest.fn(
    (expected: unknown, next: unknown, expectedGeneration?: number) =>
      mockSerialize(async () => {
        mockAtomicWriteStarted?.();
        mockAtomicWriteStarted = undefined;
        if (mockAtomicWriteGate) await mockAtomicWriteGate;
        if (
          JSON.stringify(mockStoredConfig) !== JSON.stringify(expected) ||
          (expectedGeneration !== undefined &&
            mockGeneration !== expectedGeneration)
        )
          return false;
        mockStoredConfig = next;
        mockGeneration += 1;
        return true;
      }),
  ),
  getProviderConfigGeneration: jest.fn(() => mockGeneration),
}));

import { ProviderConfig } from '../src/domain/providerConfig';
import { OAuthTokens, refreshOAuthToken } from '../src/auth/oauth';
import { disconnectProvider } from '../src/auth/providerAuth';
import { loadProviderConfig } from '../src/platform/providerConfig';
import {
  ProviderRefreshError,
  resolveProviderForSync,
} from '../src/storage/providerRuntime';

beforeEach(() => {
  mockStoredConfig = { type: 'none' };
  mockStoredConnection = null;
  mockGeneration = 0;
  mockProviderConfigQueue = Promise.resolve();
  mockAtomicWriteStarted = undefined;
  mockAtomicWriteGate = undefined;
});

test('Google runtime reacquires the saved account before Drive access without persisting the short-lived token', async () => {
  const config: ProviderConfig = {
    type: 'google-drive',
    googleDrive: {
      folderId: 'folder-a',
      accountId: 'account-a',
      accountName: 'person@example.com',
      connectionId: 'connection-a',
      accessToken: 'expired-access',
      expiresAt: 1,
    },
  };
  const connection = {
    version: 2 as const,
    id: 'connection-a',
    provider: 'google-drive' as const,
    accountId: 'account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    credentialRef: 'credential-a',
    destinationId: 'folder-a',
  };
  mockStoredConfig = config;
  mockStoredConnection = connection;
  const googleSession = {
    connect: jest.fn(),
    acquire: jest.fn(async () => ({
      token: 'fresh-access',
      accountId: 'account-a',
      expiresAt: 123_456,
    })),
    disconnect: jest.fn(),
  };

  const resolved = await resolveProviderForSync(config, {
    googleSession,
  } as never);

  expect(googleSession.acquire).toHaveBeenCalledWith(connection, false);
  expect(
    (resolved?.provider as unknown as { config: { accessToken?: string } })
      .config,
  ).toMatchObject({
    accessToken: 'fresh-access',
  });
  expect(mockStoredConfig).toEqual(config);
});

function googleConnection(
  accountId: string,
  destinationId: string,
  overrides: Partial<{ id: string; accountName: string }> = {},
) {
  return {
    version: 2 as const,
    id: overrides.id ?? 'connection-a',
    provider: 'google-drive' as const,
    accountId,
    accountName: overrides.accountName ?? 'person@example.com',
    accountLabel: 'Display A',
    credentialRef: 'credential-a',
    destinationId,
  };
}

function googleRuntimeConfig(
  linkage: Partial<{
    accountId: string;
    accountName: string;
    connectionId: string;
    folderId: string;
  }> = {},
): ProviderConfig {
  return {
    type: 'google-drive',
    googleDrive: {
      folderId: linkage.folderId ?? 'folder-a',
      accountId: linkage.accountId ?? 'account-a',
      accountName: linkage.accountName ?? 'person@example.com',
      connectionId: linkage.connectionId ?? 'connection-a',
      accessToken: 'access-a',
    },
  };
}

test('Google runtime refuses a config linked to a different account', async () => {
  const config = googleRuntimeConfig();
  mockStoredConfig = config;
  mockStoredConnection = googleConnection('account-b', 'folder-a');
  const googleSession = {
    connect: jest.fn(),
    acquire: jest.fn(),
    disconnect: jest.fn(),
  };

  await expect(
    resolveProviderForSync(config, { googleSession } as never),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'stale-connection',
    retryable: true,
  });
  expect(googleSession.acquire).not.toHaveBeenCalled();
});

test('Google runtime refuses a config linked to a different destination', async () => {
  const config = googleRuntimeConfig();
  mockStoredConfig = config;
  mockStoredConnection = googleConnection('account-a', 'folder-b');
  const googleSession = {
    connect: jest.fn(),
    acquire: jest.fn(),
    disconnect: jest.fn(),
  };

  await expect(
    resolveProviderForSync(config, { googleSession } as never),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'stale-connection',
    retryable: true,
  });
  expect(googleSession.acquire).not.toHaveBeenCalled();
});

test('Google runtime refuses torn activation with a mismatched connection ID', async () => {
  const config = googleRuntimeConfig({ connectionId: 'connection-a' });
  mockStoredConfig = config;
  mockStoredConnection = googleConnection('account-a', 'folder-a', {
    id: 'connection-b',
  });
  const googleSession = {
    connect: jest.fn(),
    acquire: jest.fn(),
    disconnect: jest.fn(),
  };

  await expect(
    resolveProviderForSync(config, { googleSession } as never),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'stale-connection',
    retryable: true,
  });
  expect(googleSession.acquire).not.toHaveBeenCalled();
});

test.each([
  ['legacy config without account linkage', { accountId: '' }],
  ['malformed empty account linkage', { accountId: '' }],
])(
  'Google runtime rejects %s as reconnect-required',
  async (_label, linkage) => {
    const config = googleRuntimeConfig(linkage);
    mockStoredConfig = config;
    mockStoredConnection = googleConnection('account-a', 'folder-a');

    await expect(resolveProviderForSync(config)).rejects.toMatchObject({
      name: 'ProviderRefreshError',
      code: 'consent-required',
      retryable: false,
    });
  },
);

test('runtime refreshes an expired token and persists the replacement', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  mockStoredConfig = config;
  const resolved = await resolveProviderForSync(config, {
    now: 100_000,
    refresh: async () => ({
      accessToken: 'new',
      refreshToken: 'refresh',
      expiresAt: 500_000,
    }),
  });
  if (!resolved) throw new Error('Provider was not resolved');
  expect(resolved.label).toBe('Dropbox');
  expect(await loadProviderConfig()).toMatchObject({
    type: 'dropbox',
    dropbox: { accessToken: 'new' },
  });
});

test('runtime maps S3 presets to the shared S3 connector', async () => {
  const config: ProviderConfig = {
    type: 's3',
    s3: {
      endpoint: 'http://127.0.0.1:9000',
      bucket: 'hushvault',
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      preset: 'minio-custom',
    },
  };
  const resolved = await resolveProviderForSync(config);
  if (!resolved) throw new Error('Provider was not resolved');
  expect(resolved.label).toBe('MinIO or custom S3');
  expect(resolved.provider.name).toBe('S3 compatible storage');
});

test('runtime preserves credentials and returns a retryable refresh error', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  mockStoredConfig = config;

  await expect(
    resolveProviderForSync(config, {
      now: 100_000,
      refresh: async () => {
        throw new Error('network timeout');
      },
    }),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'network',
    retryable: true,
  } satisfies Partial<ProviderRefreshError>);
  expect(mockStoredConfig).toEqual(config);
});

test('runtime reports revoked consent without deleting the saved config', async () => {
  const config: ProviderConfig = {
    type: 'google-drive',
    googleDrive: {
      folderId: 'folder',
      accountId: 'account-a',
      accountName: 'person@example.com',
      connectionId: 'connection-a',
      accessToken: 'old',
      refreshToken: 'refresh',
      expiresAt: 1,
    },
  };
  mockStoredConfig = config;
  mockStoredConnection = {
    version: 2,
    id: 'connection-a',
    provider: 'google-drive',
    accountId: 'account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    credentialRef: 'credential-a',
    destinationId: 'folder',
  };

  await expect(
    resolveProviderForSync(config, {
      now: 100_000,
      refresh: async () => {
        throw new Error('invalid_grant');
      },
    }),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'consent-required',
    retryable: false,
  });
  expect(mockStoredConfig).toEqual(config);
});

test('runtime classifies a realistic invalid_grant response as reconnect-required', async () => {
  const config: ProviderConfig = {
    type: 'google-drive',
    googleDrive: {
      folderId: 'folder',
      accountId: 'account-a',
      accountName: 'person@example.com',
      connectionId: 'connection-a',
      accessToken: 'old',
      refreshToken: 'refresh',
      expiresAt: 1,
    },
  };
  mockStoredConfig = config;
  mockStoredConnection = {
    version: 2,
    id: 'connection-a',
    provider: 'google-drive',
    accountId: 'account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    credentialRef: 'credential-a',
    destinationId: 'folder',
  };
  const fetchImpl = jest.fn().mockResolvedValue({
    ok: false,
    status: 400,
    json: async () => ({
      error: 'invalid_grant',
      error_description: 'The refresh token has been revoked.',
    }),
  });
  const client = {
    providerId: 'google-drive' as const,
    authorizationEndpoint: 'https://auth.example/authorize',
    tokenEndpoint: 'https://auth.example/token',
    clientId: 'public-client',
    redirectUri: 'hushvault://oauth/callback',
    scopes: ['drive.file'],
    tokenAuthStyle: 'body' as const,
  };

  await expect(
    resolveProviderForSync(config, {
      now: 100_000,
      refresh: (_providerId, tokens) =>
        refreshOAuthToken(client, tokens, fetchImpl),
    }),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'consent-required',
    retryable: false,
  });
  expect(mockStoredConfig).toEqual(config);
});

test('runtime keeps an unrelated HTTP 400 refresh failure retryable', async () => {
  const config: ProviderConfig = {
    type: 'google-drive',
    googleDrive: {
      folderId: 'folder',
      accountId: 'account-a',
      accountName: 'person@example.com',
      connectionId: 'connection-a',
      accessToken: 'old',
      refreshToken: 'refresh',
      expiresAt: 1,
    },
  };
  mockStoredConfig = config;
  mockStoredConnection = {
    version: 2,
    id: 'connection-a',
    provider: 'google-drive',
    accountId: 'account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    credentialRef: 'credential-a',
    destinationId: 'folder',
  };
  const client = {
    providerId: 'google-drive' as const,
    authorizationEndpoint: 'https://auth.example/authorize',
    tokenEndpoint: 'https://auth.example/token',
    clientId: 'public-client',
    redirectUri: 'hushvault://oauth/callback',
    scopes: ['drive.file'],
    tokenAuthStyle: 'body' as const,
  };
  const fetchImpl = jest.fn().mockResolvedValue({
    ok: false,
    status: 400,
    json: async () => ({
      error: 'invalid_request',
      error_description: 'The request could not be processed.',
    }),
  });

  await expect(
    resolveProviderForSync(config, {
      now: 100_000,
      refresh: (_providerId, tokens) =>
        refreshOAuthToken(client, tokens, fetchImpl),
    }),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'network',
    retryable: true,
  });
  expect(mockStoredConfig).toEqual(config);
});

test('runtime maps an explicit 429 refresh failure to a retryable rate-limit error', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  mockStoredConfig = config;

  await expect(
    resolveProviderForSync(config, {
      now: 100_000,
      refresh: async () => {
        const error = new Error('provider busy') as Error & { status: number };
        error.status = 429;
        throw error;
      },
    }),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'rate-limit',
    retryable: true,
  });
  expect(mockStoredConfig).toEqual(config);
});

test('runtime discards a refresh result after the config generation changes', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  mockStoredConfig = config;
  let release!: () => void;
  const pending = resolveProviderForSync(config, {
    now: 100_000,
    refresh: async () =>
      new Promise<OAuthTokens>(resolve => {
        release = () =>
          resolve({
            accessToken: 'new',
            refreshToken: 'refresh',
            expiresAt: 500_000,
          });
      }),
  });
  await Promise.resolve();
  mockGeneration = 1;
  release();

  await expect(pending).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'network',
  });
  expect(mockStoredConfig).toEqual(config);
});

test('runtime does not restore credentials after disconnecting a stale refresh caller', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  let release!: () => void;
  const pending = resolveProviderForSync(config, {
    now: 100_000,
    refresh: async () =>
      new Promise<OAuthTokens>(resolve => {
        release = () =>
          resolve({
            accessToken: 'new',
            refreshToken: 'refresh',
            expiresAt: 500_000,
          });
      }),
  });
  await Promise.resolve();
  await disconnectProvider();
  release();

  await expect(pending).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    retryable: true,
  });
  expect(mockStoredConfig).toEqual({ type: 'none' });
});

test('runtime serializes refresh saving with a concurrent disconnect', async () => {
  const config: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
  };
  mockStoredConfig = config;
  let releaseRefresh!: () => void;
  const refreshFinished = new Promise<OAuthTokens>(resolve => {
    releaseRefresh = () =>
      resolve({
        accessToken: 'new',
        refreshToken: 'refresh',
        expiresAt: 500_000,
      });
  });
  const atomicWriteStarted = new Promise<void>(resolve => {
    mockAtomicWriteStarted = resolve;
  });
  let releaseAtomicWrite!: () => void;
  mockAtomicWriteGate = new Promise<void>(resolve => {
    releaseAtomicWrite = resolve;
  });

  const pending = resolveProviderForSync(config, {
    now: 100_000,
    refresh: async () => refreshFinished,
  });
  await Promise.resolve();
  releaseRefresh();
  await expect(
    Promise.race([
      atomicWriteStarted.then(() => 'started'),
      new Promise(resolve => setTimeout(() => resolve('timeout'), 100)),
    ]),
  ).resolves.toBe('started');

  let disconnectFinished = false;
  const disconnect = disconnectProvider().then(() => {
    disconnectFinished = true;
  });
  await Promise.resolve();
  expect(disconnectFinished).toBe(false);

  releaseAtomicWrite();
  await expect(pending).resolves.toBeTruthy();
  await disconnect;
  expect(mockStoredConfig).toEqual({ type: 'none' });
});

test('runtime rejects a non-owning refresh after the active provider is replaced', async () => {
  const staleConfig: ProviderConfig = {
    type: 'dropbox',
    dropbox: {
      accessToken: 'old',
      refreshToken: 'stale-refresh',
      expiresAt: 1,
      rootPath: '/old',
    },
  };
  const replacementConfig: ProviderConfig = {
    type: 'dropbox',
    dropbox: {
      accessToken: 'replacement',
      refreshToken: 'replacement-refresh',
      expiresAt: 500_000,
      rootPath: '/new',
    },
  };
  mockStoredConfig = replacementConfig;

  await expect(
    resolveProviderForSync(staleConfig, {
      now: 100_000,
      refresh: async () => ({
        accessToken: 'new',
        refreshToken: 'stale-refresh',
        expiresAt: 500_000,
      }),
    }),
  ).rejects.toMatchObject({
    name: 'ProviderRefreshError',
    code: 'stale-connection',
    retryable: true,
  });
  expect(mockStoredConfig).toEqual(replacementConfig);
});

test('runtime shares one refresh only for the same credential identity', async () => {
  const first: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old-a', refreshToken: 'refresh-a', expiresAt: 1 },
  };
  const second: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'old-b', refreshToken: 'refresh-b', expiresAt: 1 },
  };
  let refreshCalls = 0;
  const releases: Array<() => void> = [];
  const refresh = jest.fn(async (_providerId, tokens) => {
    refreshCalls += 1;
    await new Promise<void>(resolve => releases.push(resolve));
    return {
      accessToken: `${tokens.accessToken}-new`,
      refreshToken: tokens.refreshToken,
      expiresAt: 500_000,
    };
  });
  const firstFlight = resolveProviderForSync(first, {
    now: 100_000,
    refresh,
  });
  await Promise.resolve();
  const sameFlight = resolveProviderForSync(first, {
    now: 100_000,
    refresh,
  });
  const unrelatedFlight = resolveProviderForSync(second, {
    now: 100_000,
    refresh,
  });
  await Promise.resolve();
  expect(refreshCalls).toBe(2);
  releases.forEach(release => release());
  await expect(firstFlight).resolves.toBeTruthy();
  await expect(sameFlight).resolves.toBeTruthy();
  await expect(unrelatedFlight).resolves.toBeTruthy();
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('runtime does not share refresh flights across destinations with the same access token', async () => {
  const first: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'same-access', expiresAt: 1, rootPath: '/first' },
  };
  const second: ProviderConfig = {
    type: 'dropbox',
    dropbox: { accessToken: 'same-access', expiresAt: 1, rootPath: '/second' },
  };
  let refreshCalls = 0;
  const releases: Array<() => void> = [];
  const refresh = jest.fn(async () => {
    refreshCalls += 1;
    await new Promise<void>(resolve => releases.push(resolve));
    return { accessToken: 'refreshed', expiresAt: 500_000 };
  });

  const firstFlight = resolveProviderForSync(first, { now: 100_000, refresh });
  await Promise.resolve();
  const secondFlight = resolveProviderForSync(second, {
    now: 100_000,
    refresh,
  });
  await Promise.resolve();

  expect(refreshCalls).toBe(2);
  releases.forEach(release => release());
  await expect(firstFlight).resolves.toBeTruthy();
  await expect(secondFlight).resolves.toBeTruthy();
});
