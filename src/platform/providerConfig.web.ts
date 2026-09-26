import { ProviderConfig } from '../domain/providerConfig';
export {
  consumeReconnectRequired,
  getReconnectRequired,
  hasReconnectRequired,
  loadConnection,
  migrateLegacyProviderConfig,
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
  PROVIDER_RECONNECT_REQUIRED_EVENT,
} from '../providers/connectionStore.web';

let memoryConfig: ProviderConfig = { type: 'none' };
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

export async function saveProviderConfig(
  config: ProviderConfig,
): Promise<void> {
  return serialize(async () => {
    memoryConfig = config;
    providerConfigGeneration += 1;
  });
}

export async function loadProviderConfig(): Promise<ProviderConfig> {
  return serialize(async () => memoryConfig);
}

export async function saveProviderConfigIfCurrent(
  expected: ProviderConfig,
  next: ProviderConfig,
  expectedGeneration?: number,
): Promise<boolean> {
  return serialize(async () => {
    if (
      JSON.stringify(memoryConfig) !== JSON.stringify(expected) ||
      (expectedGeneration !== undefined &&
        providerConfigGeneration !== expectedGeneration)
    )
      return false;
    memoryConfig = next;
    providerConfigGeneration += 1;
    return true;
  });
}

export function getProviderConfigGeneration(): number {
  return providerConfigGeneration;
}
