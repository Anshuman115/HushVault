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
}));

import {
  loadProviderConfig,
  saveProviderConfig,
  saveProviderConfigIfCurrent,
  getProviderConfigGeneration,
} from '../src/platform/providerConfig';
import {
  loadProviderConfig as loadWebProviderConfig,
  saveProviderConfig as saveWebProviderConfig,
  saveProviderConfigIfCurrent as saveWebProviderConfigIfCurrent,
  getProviderConfigGeneration as getWebProviderConfigGeneration,
} from '../src/platform/providerConfig.web';
import { ProviderConfig } from '../src/domain/providerConfig';

const config: ProviderConfig = {
  type: 'dropbox',
  dropbox: { accessToken: 'access', refreshToken: 'refresh', expiresAt: 1 },
};
const refreshed: ProviderConfig = {
  type: 'dropbox',
  dropbox: {
    accessToken: 'new-access',
    refreshToken: 'refresh',
    expiresAt: 500_000,
  },
};

test('native provider config queue linearizes compare-and-write before disconnect', async () => {
  await saveProviderConfig(config);
  const generation = getProviderConfigGeneration();
  const refreshWrite = saveProviderConfigIfCurrent(
    config,
    refreshed,
    generation,
  );
  const disconnect = saveProviderConfig({ type: 'none' });

  await expect(refreshWrite).resolves.toBe(true);
  await expect(disconnect).resolves.toBeUndefined();
  await expect(loadProviderConfig()).resolves.toEqual({ type: 'none' });
});

test('web provider config queue linearizes compare-and-write before disconnect', async () => {
  await saveWebProviderConfig(config);
  const generation = getWebProviderConfigGeneration();
  const refreshWrite = saveWebProviderConfigIfCurrent(
    config,
    refreshed,
    generation,
  );
  const disconnect = saveWebProviderConfig({ type: 'none' });

  await expect(refreshWrite).resolves.toBe(true);
  await expect(disconnect).resolves.toBeUndefined();
  await expect(loadWebProviderConfig()).resolves.toEqual({ type: 'none' });
});
