import {
  createVault,
  createVaultConfigForKey,
  unlockRecovery,
  unlockVault,
  VaultConfig,
} from '../crypto/vault';
import { loadVaultConfig, saveVaultConfig } from '../platform/secureConfig';
import { formatRecoveryKey, parseRecoveryKey } from '../crypto/recovery';
import {
  changeCloudVaultPassword,
  openCloudVault,
  publishCloudVault,
  uploadStatus,
} from '../platform/cloudVault';
import {
  biometricsAreSupported as platformBiometricsAreSupported,
  biometricUnlockIsAvailable as platformBiometricUnlockIsAvailable,
  biometricUnlockIsEnabled as platformBiometricUnlockIsEnabled,
  disableBiometricUnlock as platformDisableBiometricUnlock,
  enableBiometricUnlock as platformEnableBiometricUnlock,
  unlockWithBiometrics as platformUnlockWithBiometrics,
} from '../platform/biometrics';
import { errorText } from './errorText';

export type VaultSession = {
  vaultKey: Uint8Array;
  config: VaultConfig;
};

/** Nothing is stored yet: the caller saves the config once the user has seen the recovery key. */
export async function createVaultSession(
  password: string,
): Promise<{ session: VaultSession; recoveryKey: string }> {
  if (await loadVaultConfig()) {
    throw new Error('A vault already exists. Unlock it instead.');
  }
  const setup = await createVault(password);
  return {
    session: { vaultKey: setup.vaultKey, config: setup.config },
    recoveryKey: formatRecoveryKey(setup.recoverySecret),
  };
}

export function saveNewVault(session: VaultSession): Promise<void> {
  return saveVaultConfig(session.config);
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
  if (!config) throw new Error('No vault has been created yet');
  const vaultKey = await unlockRecovery(
    parseRecoveryKey(recoveryKey),
    config.recovery,
  );
  const nextConfig = await createVaultConfigForKey(
    newPassword,
    vaultKey,
    config.vaultId,
    config.recovery,
  );
  // Published first, so a failure leaves the old password working on this phone and in the cloud.
  await publishCloudVault(vaultKey, nextConfig);
  await saveVaultConfig(nextConfig);
  return { vaultKey, config: nextConfig };
}

/**
 * Wraps the same vault key under [next] with a fresh salt; the recovery key and fingerprint unlock are untouched.
 * [onChanged] gets the new config as soon as it is saved on this phone, before the cloud copy is updated.
 */
export async function changeVaultPassword(
  current: string,
  next: string,
  onChanged: (config: VaultConfig) => void,
): Promise<void> {
  if ((await uploadStatus()).running)
    throw new Error('Wait for the upload to finish.');
  const config = await loadVaultConfig();
  if (!config) throw new Error('No vault has been created yet');
  const vaultKey = await unlockVault(current, config);
  const nextConfig = await createVaultConfigForKey(
    next,
    vaultKey,
    config.vaultId,
    config.recovery,
  );
  await saveVaultConfig(nextConfig);
  onChanged(nextConfig);
  try {
    await changeCloudVaultPassword(vaultKey, nextConfig);
  } catch (error) {
    throw new Error(
      `Password changed on this phone. Could not update the cloud copy: ${errorText(
        error,
        'Try again.',
      )}`,
    );
  }
}

/** The first config, among those found in the account, that the secret unlocks. */
async function firstUnlocked(
  configs: VaultConfig[],
  unlock: (config: VaultConfig) => Promise<Uint8Array>,
) {
  for (const config of configs) {
    try {
      return { config, vaultKey: await unlock(config) };
    } catch {
      // The account may hold another vault that this secret opens.
    }
  }
  return null;
}

async function startOpenedVault(
  vaultKey: Uint8Array,
  config: VaultConfig,
): Promise<VaultSession> {
  await openCloudVault(vaultKey, config);
  await saveVaultConfig(config);
  return { vaultKey, config };
}

/** Opens a vault found in a connected storage account on a phone that has none. */
export async function openExistingVault(
  configs: VaultConfig[],
  password: string,
): Promise<VaultSession> {
  const found = await firstUnlocked(configs, config =>
    unlockVault(password, config),
  );
  if (!found) throw new Error('Vault password was not accepted');
  return startOpenedVault(found.vaultKey, found.config);
}

/** The recovery key opens the vault and [newPassword] replaces the password in the config written to the cloud. */
export async function openExistingVaultWithRecovery(
  configs: VaultConfig[],
  recoveryKey: string,
  newPassword: string,
): Promise<VaultSession> {
  const secret = parseRecoveryKey(recoveryKey);
  const found = await firstUnlocked(configs, config =>
    unlockRecovery(secret, config.recovery),
  );
  if (!found) throw new Error('Recovery key was not accepted');
  const config = await createVaultConfigForKey(
    newPassword,
    found.vaultKey,
    found.config.vaultId,
    found.config.recovery,
  );
  return startOpenedVault(found.vaultKey, config);
}

/** False when the user dismissed the system prompt. */
export function enableBiometricUnlock(vaultKey: Uint8Array): Promise<boolean> {
  return platformEnableBiometricUnlock(vaultKey);
}

export async function disableBiometricUnlock(): Promise<void> {
  await platformDisableBiometricUnlock();
}

/** Null when the user dismissed the system prompt. */
export async function unlockWithBiometrics(): Promise<VaultSession | null> {
  const vaultKey = await platformUnlockWithBiometrics();
  if (!vaultKey) return null;
  const config = await loadVaultConfig();
  if (!config) throw new Error('No vault has been created yet');
  return { vaultKey, config };
}

export function biometricsAreSupported(): Promise<boolean> {
  return platformBiometricsAreSupported();
}

export function biometricUnlockIsEnabled(): Promise<boolean> {
  return platformBiometricUnlockIsEnabled();
}

/** Fingerprint unlock is worth offering when the phone supports it and it is not on yet. */
export async function shouldOfferBiometricUnlock(): Promise<boolean> {
  const [supported, enabled] = await Promise.all([
    platformBiometricsAreSupported(),
    platformBiometricUnlockIsEnabled(),
  ]);
  return supported && !enabled;
}

export function biometricUnlockIsAvailable(): Promise<boolean> {
  return platformBiometricUnlockIsAvailable();
}
