const mockKeychainStore = new Map<
  string,
  { username: string; password: string }
>();

jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn(
    async ({ service }: { service: string }) =>
      mockKeychainStore.get(service) ?? false,
  ),
  setGenericPassword: jest.fn(
    async (
      username: string,
      password: string,
      { service }: { service: string },
    ) => {
      mockKeychainStore.set(service, { username, password });
      return true;
    },
  ),
  resetGenericPassword: jest.fn(async ({ service }: { service: string }) => {
    mockKeychainStore.delete(service);
    return true;
  }),
}));

import {
  connectionForManualConfig,
  MigrationRecoveryError,
  migrateLegacyProviderConfig,
  readCredential,
  readConnection,
  readPendingGoogleRevoke,
  readPendingGoogleRevokes,
  removeCredential,
  stageCredential,
  clearPendingGoogleRevoke,
  writePendingGoogleRevoke,
  writeConnection,
} from '../src/providers/connectionStore';
import {
  connectionForManualConfig as webConnectionForManualConfig,
  MigrationRecoveryError as WebMigrationRecoveryError,
  migrateLegacyProviderConfig as webMigrateLegacyProviderConfig,
  readConnection as webReadConnection,
  readCredential as webReadCredential,
  removeCredential as webRemoveCredential,
  stageCredential as webStageCredential,
  writeConnection as webWriteConnection,
} from '../src/providers/connectionStore.web';
import { Connection } from '../src/providers/contracts';

const existing: Connection = {
  version: 2,
  id: 'existing',
  provider: 'webdav',
  accountId: 'manual',
  accountLabel: 'Manual storage',
  credentialRef: 'secure-existing',
  destinationId: 'https://storage.example/vault',
};

beforeEach(async () => {
  mockKeychainStore.clear();
  await writeConnection(existing);
  await webWriteConnection(existing);
});

test('requires native reconnect for legacy OAuth without guessing identity', async () => {
  const result = await migrateLegacyProviderConfig({
    type: 'google-drive',
    googleDrive: {
      folderId: 'folder',
      accessToken: 'legacy-access',
      accountLabel: 'person@example.com',
    },
  });

  expect(result).toEqual({
    kind: 'reconnect-required',
    provider: 'google-drive',
    reason: 'stable-account-id-required',
  });
  expect(await readConnection()).toEqual(existing);
});

test('retains and clears pending Google revoke obligations independently', async () => {
  const first = {
    provider: 'google-drive' as const,
    accountId: 'account-a',
    accountName: 'a@example.com',
    connectionId: 'connection-a',
    credentialRef: 'credential-a',
    destinationId: 'folder-a',
  };
  const second = {
    ...first,
    accountId: 'account-b',
    accountName: 'b@example.com',
    connectionId: 'connection-b',
    credentialRef: 'credential-b',
    destinationId: 'folder-b',
  };

  await writePendingGoogleRevoke(first);
  await writePendingGoogleRevoke(second);

  await expect(readPendingGoogleRevokes()).resolves.toEqual([first, second]);
  await expect(readPendingGoogleRevoke()).resolves.toEqual(first);

  await clearPendingGoogleRevoke(first);
  await expect(readPendingGoogleRevokes()).resolves.toEqual([second]);
});

test('stages a validated manual config and persists a secret-free connection', async () => {
  const result = await migrateLegacyProviderConfig({
    type: 'webdav',
    webdav: {
      endpoint: 'https://storage.example/vault',
      username: 'person',
      appPassword: 'legacy-secret',
    },
  });

  expect(result.kind).toBe('migrated');
  if (result.kind !== 'migrated') return;
  expect(result.connection.credentialRef).toBeTruthy();
  expect(JSON.stringify(result.connection)).not.toContain('legacy-secret');
  expect(await readConnection()).toEqual(result.connection);
});

test('keeps the active connection when migration persistence fails', async () => {
  await expect(
    migrateLegacyProviderConfig(
      {
        type: 'webdav',
        webdav: {
          endpoint: 'https://new.example/vault',
          username: 'person',
          appPassword: 'new-secret',
        },
      },
      {
        persistConnection: async () => {
          throw new Error('connection store unavailable');
        },
      },
    ),
  ).rejects.toThrow('connection store unavailable');

  expect(await readConnection()).toEqual(existing);
});

test('rolls back a partially written native migration before cleaning its credential', async () => {
  const candidate = {
    ...existing,
    id: 'new-connection',
    credentialRef: 'secure-new',
    destinationId: 'https://new.example/vault',
  };
  await expect(
    migrateLegacyProviderConfig(
      {
        type: 'webdav',
        webdav: {
          endpoint: 'https://new.example/vault',
          username: 'person',
          appPassword: 'new-secret',
        },
      },
      {
        validateManual: async () => candidate,
        persistConnection: async connection => {
          await writeConnection(connection);
          if (connection === candidate)
            throw new Error('connection write failed after mutation');
        },
      },
    ),
  ).rejects.toThrow('connection write failed after mutation');

  expect(await readConnection()).toEqual(existing);
  expect(await readCredential(candidate.credentialRef)).toBeNull();
});

test('rolls back a partially written web migration before cleaning its credential', async () => {
  const candidate = {
    ...existing,
    id: 'web-new-connection',
    credentialRef: 'web-secure-new',
    destinationId: 'https://web-new.example/vault',
  };
  await expect(
    webMigrateLegacyProviderConfig(
      {
        type: 'webdav',
        webdav: {
          endpoint: 'https://web-new.example/vault',
          username: 'person',
          appPassword: 'new-secret',
        },
      },
      {
        validateManual: async () => candidate,
        persistConnection: async connection => {
          await webWriteConnection(connection);
          if (connection === candidate)
            throw new Error('web connection write failed after mutation');
        },
      },
    ),
  ).rejects.toThrow('web connection write failed after mutation');

  expect(await webReadConnection()).toEqual(existing);
  expect(await webReadCredential(candidate.credentialRef)).toBeNull();
});

test('preserves a newer native connection during migration recovery', async () => {
  const candidate = {
    ...existing,
    id: 'new-connection',
    credentialRef: 'secure-new',
    destinationId: 'https://new.example/vault',
  };
  const newer = {
    ...candidate,
    id: 'concurrent-connection',
    destinationId: 'https://concurrent.example/vault',
  };

  await expect(
    migrateLegacyProviderConfig(
      {
        type: 'webdav',
        webdav: {
          endpoint: 'https://new.example/vault',
          username: 'person',
          appPassword: 'new-secret',
        },
      },
      {
        validateManual: async () => candidate,
        persistConnection: async connection => {
          if (connection === candidate) {
            await writeConnection(newer);
            throw new Error('native migration write failed after mutation');
          }
          await writeConnection(connection);
        },
      },
    ),
  ).rejects.toMatchObject({
    name: 'MigrationRecoveryError',
    recoveryNeeded: true,
  } satisfies Partial<MigrationRecoveryError>);

  expect(await readConnection()).toEqual(newer);
  expect(await readCredential(newer.credentialRef)).toEqual({
    type: 'webdav',
    webdav: {
      endpoint: 'https://new.example/vault',
      username: 'person',
      appPassword: 'new-secret',
    },
  });
});

test('preserves a newer web connection and its credential during migration recovery', async () => {
  const candidate = {
    ...existing,
    id: 'web-new-connection',
    credentialRef: 'web-secure-new',
    destinationId: 'https://web-new.example/vault',
  };
  const newer = {
    ...candidate,
    id: 'web-concurrent-connection',
    destinationId: 'https://web-concurrent.example/vault',
  };

  await expect(
    webMigrateLegacyProviderConfig(
      {
        type: 'webdav',
        webdav: {
          endpoint: 'https://web-new.example/vault',
          username: 'person',
          appPassword: 'new-secret',
        },
      },
      {
        validateManual: async () => candidate,
        persistConnection: async connection => {
          if (connection === candidate) {
            await webWriteConnection(newer);
            throw new Error('web migration write failed after mutation');
          }
          await webWriteConnection(connection);
        },
      },
    ),
  ).rejects.toMatchObject({
    name: 'MigrationRecoveryError',
    recoveryNeeded: true,
  } satisfies Partial<WebMigrationRecoveryError>);

  expect(await webReadConnection()).toEqual(newer);
  expect(await webReadCredential(newer.credentialRef)).toEqual({
    type: 'webdav',
    webdav: {
      endpoint: 'https://web-new.example/vault',
      username: 'person',
      appPassword: 'new-secret',
    },
  });
});

test('uses a unique staged reference when migration reuses the active reference', async () => {
  const oldConfig = {
    type: 'webdav' as const,
    webdav: {
      endpoint: 'https://storage.example/vault',
      username: 'old-user',
      appPassword: 'old-secret',
    },
  };
  const newConfig = {
    type: 'webdav' as const,
    webdav: {
      endpoint: 'https://storage.example/vault',
      username: 'new-user',
      appPassword: 'new-secret',
    },
  };
  await stageCredential(existing.credentialRef, oldConfig);

  await expect(
    migrateLegacyProviderConfig(newConfig, {
      validateManual: async () => existing,
      persistConnection: async () => {
        throw new Error('connection store unavailable');
      },
    }),
  ).rejects.toThrow('connection store unavailable');

  expect(await readCredential(existing.credentialRef)).toEqual(oldConfig);
});

test('uses the full destination hash for long manual destinations', async () => {
  const prefix = 'https://storage.example/' + 'a'.repeat(60);
  const first = await connectionForManualConfig({
    type: 'webdav',
    webdav: {
      endpoint: `${prefix}one`,
      username: 'user',
      appPassword: 'secret',
    },
  });
  const second = await connectionForManualConfig({
    type: 'webdav',
    webdav: {
      endpoint: `${prefix}two`,
      username: 'user',
      appPassword: 'secret',
    },
  });

  expect(first.credentialRef).not.toBe(second.credentialRef);
  expect(first.id).not.toBe(second.id);
});

test('web migration uses the full destination hash for long destinations', async () => {
  const prefix = 'https://storage.example/' + 'b'.repeat(60);
  const first = await webConnectionForManualConfig({
    type: 'webdav',
    webdav: {
      endpoint: `${prefix}one`,
      username: 'user',
      appPassword: 'secret',
    },
  });
  const second = await webConnectionForManualConfig({
    type: 'webdav',
    webdav: {
      endpoint: `${prefix}two`,
      username: 'user',
      appPassword: 'secret',
    },
  });

  expect(first.credentialRef).not.toBe(second.credentialRef);
  expect(first.id).not.toBe(second.id);
});

test('uses an unambiguous native S3 endpoint and bucket identity', async () => {
  const first = await connectionForManualConfig({
    type: 's3',
    s3: {
      endpoint: 'https://storage.example/base',
      bucket: 'bucket-x',
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    },
  });
  const second = await connectionForManualConfig({
    type: 's3',
    s3: {
      endpoint: 'https://storage.example/basebucket',
      bucket: '-x',
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    },
  });

  expect(first.destinationId).not.toBe(second.destinationId);
  expect(first.id).not.toBe(second.id);
  expect(first.credentialRef).not.toBe(second.credentialRef);
});

test('uses an unambiguous web S3 endpoint and bucket identity', async () => {
  const first = await webConnectionForManualConfig({
    type: 's3',
    s3: {
      endpoint: 'https://storage.example/base',
      bucket: 'bucket-x',
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    },
  });
  const second = await webConnectionForManualConfig({
    type: 's3',
    s3: {
      endpoint: 'https://storage.example/basebucket',
      bucket: '-x',
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    },
  });

  expect(first.destinationId).not.toBe(second.destinationId);
  expect(first.id).not.toBe(second.id);
  expect(first.credentialRef).not.toBe(second.credentialRef);
});

test('native connection persistence allowlists parsed fields', async () => {
  await writeConnection({
    ...existing,
    extraField: 'must not persist',
  } as Connection & { extraField: string });

  expect(await readConnection()).toEqual(existing);
});

test('web credentials are cloned on write and read', async () => {
  const config = {
    type: 'webdav' as const,
    webdav: {
      endpoint: 'https://storage.example/vault',
      username: 'person',
      appPassword: 'app-password',
    },
  };
  await webStageCredential('web-clone', config);
  config.webdav.appPassword = 'mutated-after-write';
  expect(await webReadCredential('web-clone')).toEqual({
    type: 'webdav',
    webdav: {
      endpoint: 'https://storage.example/vault',
      username: 'person',
      appPassword: 'app-password',
    },
  });

  const returned = await webReadCredential('web-clone');
  if (!returned || returned.type !== 'webdav') throw new Error('missing clone');
  returned.webdav.username = 'mutated-after-read';
  expect(await webReadCredential('web-clone')).toMatchObject({
    webdav: { username: 'person' },
  });
  await webRemoveCredential('web-clone');
  await removeCredential('secure-new');
});
