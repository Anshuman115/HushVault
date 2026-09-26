let mockStoredConfig: unknown = { type: 'none' };
let mockStoredConnection: unknown = null;
let mockPendingRevoke: unknown = null;
const events: string[] = [];
let mockPlatformOS = 'web';

jest.mock(
  'react-native',
  () => ({
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
    },
  }),
  { virtual: true },
);

jest.mock('../src/platform/providerConfig', () => ({
  loadProviderConfig: jest.fn(async () => mockStoredConfig),
  saveProviderConfig: jest.fn(async (config: unknown) => {
    events.push('save-config');
    mockStoredConfig = config;
  }),
  readPendingGoogleRevoke: jest.fn(async () => mockPendingRevoke),
  writePendingGoogleRevoke: jest.fn(async (record: unknown) => {
    events.push('write-pending-revoke');
    mockPendingRevoke = record;
  }),
  clearPendingGoogleRevoke: jest.fn(async () => {
    events.push('clear-pending-revoke');
    mockPendingRevoke = null;
  }),
}));

jest.mock('../src/providers/connectionStore', () => ({
  readConnection: jest.fn(async () => mockStoredConnection),
  writeConnection: jest.fn(async (connection: unknown) => {
    events.push('write-connection');
    mockStoredConnection = connection;
  }),
  stageCredential: jest.fn(async () => events.push('stage-credential')),
  removeCredential: jest.fn(async (credentialRef: string) => {
    events.push(`remove:${credentialRef}`);
  }),
}));

import {
  connectOAuthProvider,
  disconnectProvider,
  GoogleRevokeLinkageError,
  retryPendingGoogleRevoke,
} from '../src/auth/providerAuth';
import type {
  NativeGoogleAccess,
  NativeGoogleSession,
} from '../src/providers/googleSession';
import type { AccountSession } from '../src/providers/contracts';

const oldConnection = {
  version: 2 as const,
  id: 'old-connection',
  provider: 'google-drive' as const,
  accountId: 'stable-account-a',
  accountName: 'person@example.com',
  accountLabel: 'A',
  credentialRef: 'old-credential',
  destinationId: 'old-folder',
};

const oldConfig = {
  type: 'google-drive' as const,
  googleDrive: {
    folderId: 'old-folder',
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    connectionId: 'old-connection',
    accessToken: 'old-access',
    accountLabel: 'A',
  },
};

function nativeGoogle(
  connectResult: NativeGoogleAccess & { accountName: string },
  acquireResult: NativeGoogleAccess & { accountName: string } = connectResult,
): NativeGoogleSession {
  return {
    connect: jest.fn(async () => connectResult),
    acquire: jest.fn(async () => acquireResult),
    disconnect: jest.fn(async () => undefined),
    cancel: jest.fn(async () => undefined),
  };
}

beforeEach(() => {
  mockStoredConfig = { type: 'none' };
  mockStoredConnection = null;
  mockPendingRevoke = null;
  mockPlatformOS = 'web';
  events.length = 0;
  jest.clearAllMocks();
});

test('Google provider cancellation returns a cancelled result without changing saved state', async () => {
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'access-a',
    grantedScopes: [],
  });
  native.connect = jest.fn(async () => {
    throw Object.assign(new Error('cancelled'), { code: 'cancelled' });
  });

  await expect(
    connectOAuthProvider('google-drive', { nativeGoogle: native }),
  ).resolves.toEqual({ kind: 'cancelled' });
  expect(mockStoredConfig).toEqual({ type: 'none' });
  expect(mockStoredConnection).toBeNull();
});

test('Google provider uses an injected session off Android', async () => {
  const googleSession = {
    connect: jest.fn(async () => ({ kind: 'cancelled' as const })),
    acquire: jest.fn(),
    disconnect: jest.fn(),
  } as AccountSession;

  await expect(
    connectOAuthProvider('google-drive', { googleSession }),
  ).resolves.toEqual({ kind: 'cancelled' });
  expect(googleSession.connect).toHaveBeenCalledTimes(1);
});

test('Google disconnect clears local state when native revoke fails', async () => {
  mockStoredConfig = oldConfig;
  mockStoredConnection = oldConnection;
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'unused',
    grantedScopes: [],
  });
  native.disconnect = jest.fn(async () => {
    throw new Error('temporary revoke failure');
  });

  await expect(
    disconnectProvider({ nativeGoogle: native }),
  ).rejects.toMatchObject({
    name: 'GoogleRevokePendingError',
    code: 'revoke-pending',
    retryable: true,
    remoteError: new Error('temporary revoke failure'),
  });
  expect(mockStoredConfig).toEqual({ type: 'none' });
  expect(mockStoredConnection).toBeNull();
  expect(mockPendingRevoke).toEqual({
    provider: 'google-drive',
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    connectionId: 'old-connection',
    credentialRef: 'old-credential',
    destinationId: 'old-folder',
  });
  expect(events).toEqual([
    'write-pending-revoke',
    'remove:old-credential',
    'write-connection',
    'save-config',
  ]);
});

test('Google disconnect does not clear a newer config after a late revoke', async () => {
  mockStoredConfig = oldConfig;
  mockStoredConnection = oldConnection;
  let releaseRevoke!: () => void;
  const revokeStarted = new Promise<void>(resolve => {
    releaseRevoke = resolve;
  });
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'unused',
    grantedScopes: [],
  });
  native.disconnect = jest.fn(async () => revokeStarted);

  const disconnect = disconnectProvider({ nativeGoogle: native });
  await Promise.resolve();
  mockStoredConfig = {
    type: 'google-drive',
    googleDrive: {
      ...oldConfig.googleDrive,
      accessToken: 'new-access',
      connectionId: 'new-connection',
    },
  };
  mockStoredConnection = {
    ...oldConnection,
    id: 'new-connection',
    credentialRef: 'new-credential',
  };
  releaseRevoke();

  await expect(disconnect).resolves.toBeUndefined();
  expect(mockStoredConfig).toMatchObject({
    type: 'google-drive',
    googleDrive: { connectionId: 'new-connection' },
  });
  expect(mockStoredConnection).toMatchObject({
    id: 'new-connection',
    credentialRef: 'new-credential',
  });
  expect(events).not.toContain('save-config');
  expect(events).not.toContain('write-connection');
});

test('Google disconnect does not report local completion when pending revoke persistence fails', async () => {
  mockStoredConfig = oldConfig;
  mockStoredConnection = oldConnection;
  const pendingWriteError = new Error('pending revoke store unavailable');
  const writePending = jest.requireMock('../src/platform/providerConfig')
    .writePendingGoogleRevoke as jest.Mock;
  writePending.mockRejectedValueOnce(pendingWriteError);
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'unused',
    grantedScopes: [],
  });
  native.disconnect = jest.fn(async () => {
    throw new Error('temporary revoke failure');
  });

  await expect(
    disconnectProvider({ nativeGoogle: native }),
  ).rejects.toMatchObject({
    name: 'GoogleRevokePendingError',
    remoteError: expect.objectContaining({
      message: 'temporary revoke failure',
    }),
    cleanupError: pendingWriteError,
  });
  expect(mockStoredConfig).toEqual(oldConfig);
  expect(mockStoredConnection).toEqual(oldConnection);
  expect(events).not.toContain('remove:old-credential');
  expect(events).not.toContain('write-connection');
  expect(events).not.toContain('save-config');
});

test('pending revoke retry skips an exact old grant after same-account reconnect', async () => {
  mockStoredConfig = {
    ...oldConfig,
    googleDrive: {
      ...oldConfig.googleDrive,
      connectionId: 'new-connection',
      accessToken: 'new-access',
    },
  };
  mockStoredConnection = {
    ...oldConnection,
    id: 'new-connection',
    credentialRef: 'new-credential',
  };
  mockPendingRevoke = {
    provider: 'google-drive',
    accountId: oldConnection.accountId,
    accountName: oldConnection.accountName,
    connectionId: oldConnection.id,
    credentialRef: oldConnection.credentialRef,
    destinationId: oldConnection.destinationId,
  };
  const native = nativeGoogle({
    accountId: oldConnection.accountId,
    accountName: oldConnection.accountName,
    accountLabel: 'A',
    accessToken: 'unused',
    grantedScopes: [],
  });

  await expect(
    retryPendingGoogleRevoke({ nativeGoogle: native }),
  ).resolves.toBe(false);
  expect(native.disconnect).not.toHaveBeenCalled();
  expect(mockPendingRevoke).not.toBeNull();
  expect(mockStoredConfig).not.toEqual({ type: 'none' });
});

test('Google disconnect does not revoke when config and connection belong to different accounts', async () => {
  mockStoredConfig = oldConfig;
  mockStoredConnection = { ...oldConnection, accountId: 'stable-account-b' };
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'unused',
    grantedScopes: [],
  });

  await expect(
    disconnectProvider({ nativeGoogle: native }),
  ).rejects.toMatchObject({
    name: 'GoogleRevokeLinkageError',
    code: 'account-mismatch',
    recoveryNeeded: true,
  } satisfies Partial<GoogleRevokeLinkageError>);
  expect(native.disconnect).not.toHaveBeenCalled();
  expect(mockStoredConfig).toEqual({ type: 'none' });
  expect(mockStoredConnection).toBeNull();
  expect(mockPendingRevoke).toBeNull();
});

test('Google disconnect fences an in-flight connect before it can persist state', async () => {
  let resolveConnect!: (result: {
    kind: 'connected';
    connection: typeof oldConnection;
  }) => void;
  let connectStarted!: () => void;
  const started = new Promise<void>(resolve => {
    connectStarted = resolve;
  });
  const connection = {
    ...oldConnection,
    id: 'new-connection',
    credentialRef: 'new-credential',
  };
  const googleSession = {
    connect: jest.fn(
      () =>
        new Promise(resolve => {
          connectStarted();
          resolveConnect = resolve as typeof resolveConnect;
        }),
    ),
    acquire: jest.fn(async () => ({
      token: 'new-access',
      accountId: 'stable-account-a',
    })),
    disconnect: jest.fn(async () => undefined),
  } as AccountSession;
  const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        id: 'old-folder',
        name: 'HushVault',
        mimeType: 'application/vnd.google-apps.folder',
        trashed: false,
      }),
      { status: 200 },
    ),
  );

  const connectPromise = connectOAuthProvider('google-drive', {
    googleSession,
  });
  await started;
  await disconnectProvider({ googleSession });
  resolveConnect({ kind: 'connected', connection });

  try {
    await expect(connectPromise).rejects.toMatchObject({ code: 'superseded' });
  } finally {
    fetchSpy.mockRestore();
  }
  expect(mockStoredConfig).toEqual({ type: 'none' });
  expect(mockStoredConnection).toBeNull();
  expect(events).not.toContain('stage-credential');
});

test('a later disconnect retries a durable pending Google revoke when local config is none', async () => {
  mockStoredConfig = oldConfig;
  mockStoredConnection = oldConnection;
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'unused',
    grantedScopes: [],
  });
  native.disconnect = jest
    .fn()
    .mockRejectedValueOnce(new Error('temporary revoke failure'))
    .mockResolvedValueOnce(undefined);

  await expect(
    disconnectProvider({ nativeGoogle: native }),
  ).rejects.toMatchObject({
    code: 'revoke-pending',
  });
  expect(mockPendingRevoke).toEqual({
    provider: 'google-drive',
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    connectionId: 'old-connection',
    credentialRef: 'old-credential',
    destinationId: 'old-folder',
  });

  await expect(
    disconnectProvider({ nativeGoogle: native }),
  ).resolves.toBeUndefined();
  expect(native.disconnect).toHaveBeenCalledTimes(2);
  expect(mockPendingRevoke).toBeNull();
});

test('Google replacement removes the old credential only after the new connection is active', async () => {
  mockStoredConfig = oldConfig;
  mockStoredConnection = oldConnection;
  const native = nativeGoogle({
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    accountLabel: 'A',
    accessToken: 'new-access',
    grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
  });
  const fetchSpy = jest
    .spyOn(global, 'fetch')
    .mockImplementation(async input => {
      const url = String(input);
      if (url.includes('/files?'))
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'old-folder',
                name: 'HushVault',
                mimeType: 'application/vnd.google-apps.folder',
                trashed: false,
              },
            ],
          }),
          { status: 200 },
        );
      return new Response(
        JSON.stringify({
          id: 'old-folder',
          name: 'Renamed HushVault',
          mimeType: 'application/vnd.google-apps.folder',
          trashed: false,
        }),
        { status: 200 },
      );
    });

  try {
    await connectOAuthProvider('google-drive', { nativeGoogle: native });
  } finally {
    fetchSpy.mockRestore();
  }

  expect(mockStoredConfig).toMatchObject({
    type: 'google-drive',
    googleDrive: {
      accessToken: 'new-access',
      accountId: 'stable-account-a',
      accountName: 'person@example.com',
      connectionId: expect.any(String),
    },
  });
  const activeConnection = mockStoredConnection as { id: string };
  expect(mockStoredConnection).toMatchObject({
    provider: 'google-drive',
    accountId: 'stable-account-a',
    accountName: 'person@example.com',
    destinationId: 'old-folder',
  });
  expect(mockStoredConfig).toMatchObject({
    googleDrive: { connectionId: activeConnection.id },
  });
  expect(events.indexOf('write-connection')).toBeGreaterThanOrEqual(0);
  expect(events.indexOf('remove:old-credential')).toBeGreaterThan(
    events.indexOf('write-connection'),
  );
});
