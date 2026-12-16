import * as Keychain from 'react-native-keychain';
import { VaultConfig } from '../crypto/vault';

const SERVICE = 'com.hushvault.vault-config';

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
