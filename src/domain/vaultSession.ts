import {
  createVault,
  createVaultConfigForKey,
  unlockVault,
  VaultConfig,
} from '../crypto/vault';
import {
  loadRecoveryEnvelope,
  loadVaultConfig,
  saveVaultConfig,
} from '../platform/secureConfig';
import { parseRecoveryKey, unlockRecovery } from '../crypto/recovery';
import {
  biometricUnlockIsAvailable as platformBiometricUnlockIsAvailable,
  disableBiometricUnlock as platformDisableBiometricUnlock,
  enableBiometricUnlock as platformEnableBiometricUnlock,
  unlockWithBiometrics as platformUnlockWithBiometrics,
} from '../platform/biometrics';

export type VaultSession = {
  vaultKey: Uint8Array;
  config: VaultConfig;
};

export async function createVaultSession(
  password: string,
): Promise<VaultSession> {
  if (await loadVaultConfig()) {
    throw new Error('A vault already exists. Unlock it instead.');
  }
  const setup = await createVault(password);
  await saveVaultConfig(setup.config);
  return { vaultKey: setup.vaultKey, config: setup.config };
}

export async function unlockVaultSession(
  password: string,
): Promise<VaultSession> {
  const config = await loadVaultConfig();
  if (!config) throw new Error('No vault has been created yet');
  const vaultKey = await unlockVault(password, config);
  return { vaultKey, config };
}

export async function unlockVaultSessionWithRecovery(
  recoveryKey: string,
  newPassword: string,
): Promise<VaultSession> {
  const config = await loadVaultConfig();
  const envelope = await loadRecoveryEnvelope();
  if (!config || !envelope) throw new Error('No recovery key has been created');
  const vaultKey = await unlockRecovery(
    parseRecoveryKey(recoveryKey),
    envelope,
  );
  const nextConfig = await createVaultConfigForKey(
    newPassword,
    vaultKey,
    config.vaultId,
  );
  await saveVaultConfig(nextConfig);
  if (await platformBiometricUnlockIsAvailable())
    await platformEnableBiometricUnlock(vaultKey);
  return { vaultKey, config: nextConfig };
}

export async function enableBiometricUnlock(
  vaultKey: Uint8Array,
): Promise<void> {
  await platformEnableBiometricUnlock(vaultKey);
}

export async function disableBiometricUnlock(): Promise<void> {
  await platformDisableBiometricUnlock();
}

export async function unlockWithBiometrics(): Promise<VaultSession> {
  const vaultKey = await platformUnlockWithBiometrics();
  const config = await loadVaultConfig();
  if (!config) throw new Error('No vault has been created yet');
  return { vaultKey, config };
}

export async function biometricUnlockIsAvailable(): Promise<boolean> {
  return platformBiometricUnlockIsAvailable();
}
