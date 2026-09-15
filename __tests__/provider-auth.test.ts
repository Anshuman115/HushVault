let mockStoredConfig: unknown = { type: 'none' };

jest.mock('../src/platform/providerConfig', () => ({
  loadProviderConfig: jest.fn(async () => mockStoredConfig),
  saveProviderConfig: jest.fn(async (config: unknown) => {
    mockStoredConfig = config;
  }),
}));

import {
  connectOAuthProvider,
  disconnectProvider,
} from '../src/auth/providerAuth';
import {
  loadProviderConfig,
  saveProviderConfig,
} from '../src/platform/providerConfig';

beforeEach(() => {
  mockStoredConfig = { type: 'none' };
  jest.clearAllMocks();
});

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
