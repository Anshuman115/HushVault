import * as Keychain from 'react-native-keychain';
import {
  ProviderConfig,
  parseProviderConfig,
  serializeProviderConfig,
} from '../domain/providerConfig';
export {
  loadConnection,
  readConnection,
  saveConnection,
  readCredential,
  readPendingGoogleRevoke,
  readPendingGoogleRevokes,
  stageCredential,
  clearPendingGoogleRevoke,
  writePendingGoogleRevoke,
  writeConnection,
  writeConnectionIfCurrent,
  migrateLegacyProviderConfig,
} from '../providers/connectionStore';

const SERVICE = 'com.hushvault.provider-config';
let providerConfigGeneration = 0;
let providerConfigQueue = Promise.resolve();

function serialize<T>(action: () => Promise<T>): Promise<T> {
  const next = providerConfigQueue.then(action, action);
  providerConfigQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function readStoredProviderConfig(): Promise<ProviderConfig> {
  const credentials = await Keychain.getGenericPassword({ service: SERVICE });
  if (!credentials) return { type: 'none' };
  return parseProviderConfig(credentials.password);
}

async function writeStoredProviderConfig(
  config: ProviderConfig,
): Promise<void> {
  await Keychain.setGenericPassword(
    'hushvault-provider',
    serializeProviderConfig(config),
    {
      service: SERVICE,
    },
  );
  providerConfigGeneration += 1;
}

export async function saveProviderConfig(
  config: ProviderConfig,
): Promise<void> {
  return serialize(() => writeStoredProviderConfig(config));
}

export async function loadProviderConfig(): Promise<ProviderConfig> {
  return serialize(readStoredProviderConfig);
}

export async function saveProviderConfigIfCurrent(
  expected: ProviderConfig,
  next: ProviderConfig,
  expectedGeneration?: number,
): Promise<boolean> {
  return serialize(async () => {
    const current = await readStoredProviderConfig();
    if (
      JSON.stringify(current) !== JSON.stringify(expected) ||
      (expectedGeneration !== undefined &&
        providerConfigGeneration !== expectedGeneration)
    )
      return false;
    await writeStoredProviderConfig(next);
    return true;
  });
}

export function getProviderConfigGeneration(): number {
  return providerConfigGeneration;
}
