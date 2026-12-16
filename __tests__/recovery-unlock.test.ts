import { createVault, unlockVault } from '../src/crypto/vault';
import { formatRecoveryKey } from '../src/crypto/recovery';
import { unlockVaultSessionWithRecovery } from '../src/domain/vaultSession';
import { loadVaultConfig, saveVaultConfig } from '../src/platform/secureConfig';
import { enableBiometricUnlock } from '../src/platform/biometrics';
import * as cloud from '../src/platform/cloudVault';
import { publishedVault, resetCloud } from './support/fakeCloudVault';

jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf'));
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/biometrics', () => ({
  enableBiometricUnlock: jest.fn(),
}));
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn(),
  saveVaultConfig: jest.fn(),
}));

beforeEach(() => {
  resetCloud();
  jest.mocked(saveVaultConfig).mockReset();
});

test('recovering on a phone that has the vault publishes the new password config before saving it', async () => {
  const setup = await createVault('old password long');
  jest.mocked(loadVaultConfig).mockResolvedValue(setup.config);

  const session = await unlockVaultSessionWithRecovery(
    formatRecoveryKey(setup.recoverySecret),
    'new password long',
  );

  const published = publishedVault()!.config;
  expect(published).toEqual(session.config);
  expect(saveVaultConfig).toHaveBeenCalledWith(published);
  expect(enableBiometricUnlock).not.toHaveBeenCalled();
  expect(await unlockVault('new password long', published)).toEqual(
    setup.vaultKey,
  );
  await expect(unlockVault('old password long', published)).rejects.toThrow();
});

test('a failed publish leaves the old password in place', async () => {
  const setup = await createVault('old password long');
  jest.mocked(loadVaultConfig).mockResolvedValue(setup.config);
  jest
    .spyOn(cloud, 'publishCloudVault')
    .mockRejectedValueOnce(new Error('Drive request failed with 500'));

  await expect(
    unlockVaultSessionWithRecovery(
      formatRecoveryKey(setup.recoverySecret),
      'new password long',
    ),
  ).rejects.toThrow('Drive request failed with 500');

  expect(saveVaultConfig).not.toHaveBeenCalled();
});
