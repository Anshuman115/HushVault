import * as Keychain from 'react-native-keychain';
import { VaultConfig } from '../crypto/vault';

const SERVICE = 'com.hushvault.vault-config';

// Every keychain read is a Keystore decryption, which is slow on some phones, and an unlock
// needs the config after it has already waited on the lock screen. Read it once per run.
let loaded: VaultConfig | null = null;

export async function saveVaultConfig(config: VaultConfig): Promise<void> {
  await Keychain.setGenericPassword('hushvault', JSON.stringify(config), {
    service: SERVICE,
  });
  loaded = config;
}

export async function loadVaultConfig(): Promise<VaultConfig | null> {
  if (loaded) return loaded;
  const credentials = await Keychain.getGenericPassword({ service: SERVICE });
  if (!credentials) return null;
  try {
    loaded = JSON.parse(credentials.password) as VaultConfig;
  } catch {
    throw new Error('Vault settings could not be read');
  }
  return loaded;
}
