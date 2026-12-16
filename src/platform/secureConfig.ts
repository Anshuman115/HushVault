import * as Keychain from 'react-native-keychain';
import { VaultConfig } from '../crypto/vault';
import { RecoveryEnvelope } from '../crypto/recovery';

const SERVICE = 'com.hushvault.vault-config';
const RECOVERY_SERVICE = 'com.hushvault.recovery-envelope';

export async function saveVaultConfig(config: VaultConfig): Promise<void> {
  await Keychain.setGenericPassword('hushvault', JSON.stringify(config), {
    service: SERVICE,
  });
}

export async function loadVaultConfig(): Promise<VaultConfig | null> {
  const credentials = await Keychain.getGenericPassword({ service: SERVICE });
  if (!credentials) return null;
  try {
    return JSON.parse(credentials.password) as VaultConfig;
  } catch {
    throw new Error('Vault settings could not be read');
  }
}

export async function saveRecoveryEnvelope(
  envelope: RecoveryEnvelope,
): Promise<void> {
  await Keychain.setGenericPassword('recovery', JSON.stringify(envelope), {
    service: RECOVERY_SERVICE,
  });
}

export async function loadRecoveryEnvelope(): Promise<RecoveryEnvelope | null> {
  const credentials = await Keychain.getGenericPassword({
    service: RECOVERY_SERVICE,
  });
  if (!credentials) return null;
  try {
    return JSON.parse(credentials.password) as RecoveryEnvelope;
  } catch {
    throw new Error('Recovery settings could not be read');
  }
}
