import { VaultConfig } from '../crypto/vault';
import { RecoveryEnvelope } from '../crypto/recovery';

const configKey = 'hushvault.vault.config';
const recoveryKey = 'hushvault.recovery.envelope';

export async function saveVaultConfig(config: VaultConfig): Promise<void> {
  localStorage.setItem(configKey, JSON.stringify(config));
}

export async function loadVaultConfig(): Promise<VaultConfig | null> {
  const saved = localStorage.getItem(configKey);
  if (!saved) return null;
  try {
    return JSON.parse(saved) as VaultConfig;
  } catch {
    throw new Error('Vault settings could not be read');
  }
}

export async function saveRecoveryEnvelope(
  envelope: RecoveryEnvelope,
): Promise<void> {
  localStorage.setItem(recoveryKey, JSON.stringify(envelope));
}

export async function loadRecoveryEnvelope(): Promise<RecoveryEnvelope | null> {
  const saved = localStorage.getItem(recoveryKey);
  if (!saved) return null;
  try {
    return JSON.parse(saved) as RecoveryEnvelope;
  } catch {
    throw new Error('Recovery settings could not be read');
  }
}
