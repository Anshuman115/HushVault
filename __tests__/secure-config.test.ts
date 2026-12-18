import * as Keychain from 'react-native-keychain';
import type { VaultConfig } from '../src/crypto/vault';

jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
}));

const keychain = jest.mocked(Keychain);
const stored = { vaultId: 'stored' } as unknown as VaultConfig;
const changed = { vaultId: 'changed' } as unknown as VaultConfig;

function freshSecureConfig() {
  let secureConfig!: typeof import('../src/platform/secureConfig');
  jest.isolateModules(() => {
    secureConfig = require('../src/platform/secureConfig');
  });
  return secureConfig;
}

beforeEach(() => {
  keychain.getGenericPassword.mockReset();
  keychain.setGenericPassword.mockReset();
  keychain.getGenericPassword.mockResolvedValue({
    username: 'hushvault',
    password: JSON.stringify(stored),
    service: 'com.hushvault.vault-config',
    storage: 'keychain',
  } as unknown as Keychain.UserCredentials);
});

test('the config is read from the keychain once', async () => {
  const { loadVaultConfig } = freshSecureConfig();

  expect(await loadVaultConfig()).toEqual(stored);
  expect(await loadVaultConfig()).toEqual(stored);

  expect(keychain.getGenericPassword).toHaveBeenCalledTimes(1);
});

test('a saved config is what loads next, without another keychain read', async () => {
  const { loadVaultConfig, saveVaultConfig } = freshSecureConfig();
  await loadVaultConfig();

  await saveVaultConfig(changed);

  expect(await loadVaultConfig()).toEqual(changed);
  expect(keychain.getGenericPassword).toHaveBeenCalledTimes(1);
});

test('a failed save keeps the previous config', async () => {
  const { loadVaultConfig, saveVaultConfig } = freshSecureConfig();
  await loadVaultConfig();
  keychain.setGenericPassword.mockRejectedValueOnce(new Error('Keystore'));

  await expect(saveVaultConfig(changed)).rejects.toThrow('Keystore');

  expect(await loadVaultConfig()).toEqual(stored);
});

test('without a vault nothing is cached', async () => {
  const { loadVaultConfig } = freshSecureConfig();
  keychain.getGenericPassword.mockResolvedValueOnce(false);

  expect(await loadVaultConfig()).toBeNull();
  expect(await loadVaultConfig()).toEqual(stored);
});
