let mockStoredConfig: unknown = { type: 'none' };

jest.mock('../src/platform/providerConfig', () => ({
  loadProviderConfig: jest.fn(async () => mockStoredConfig),
  saveProviderConfig: jest.fn(async (config: unknown) => {
    mockStoredConfig = config;
  }),
}));

import { ProviderConfig } from '../src/domain/providerConfig';
import { loadProviderConfig } from '../src/platform/providerConfig';
import { resolveProviderForSync } from '../src/storage/providerRuntime';

beforeEach(() => {
  mockStoredConfig = { type: 'none' };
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
