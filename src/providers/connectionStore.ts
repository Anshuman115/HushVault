import * as Keychain from 'react-native-keychain';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToBase64, textToBytes } from '../crypto/encoding';
import { secureRandomBytes } from '../crypto/random';
import { ProviderConfig } from '../domain/providerConfig';
import { Connection, PendingProviderRevoke, ProviderId } from './contracts';

const CONNECTION_SERVICE = 'com.hushvault.active-connection';
const CREDENTIAL_SERVICE = 'com.hushvault.provider-credentials';
const PENDING_REVOKE_SERVICE = 'com.hushvault.pending-provider-revoke';
const BACKUP_DESTINATION_SERVICE = 'com.hushvault.backup-destination';
let connectionQueue = Promise.resolve();

export type BackupDestinationState = {
  connectionId: string;
  startsAfter: number;
  generation: number;
};

function serializeConnection<T>(action: () => Promise<T>): Promise<T> {
  const next = connectionQueue.then(action, action);
  connectionQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function credentialService(credentialRef: string): string {
  return `${CREDENTIAL_SERVICE}.${encodeURIComponent(credentialRef)}`;
}

export type LegacyMigrationResult =
  | { kind: 'not-needed' }
  | {
      kind: 'reconnect-required';
      provider: 'google-drive' | 'dropbox' | 'onedrive' | 'box';
      reason: 'stable-account-id-required';
    }
  | { kind: 'migrated'; connection: Connection };

export type LegacyMigrationDependencies = {
  validateManual?: (config: ProviderConfig) => Promise<Connection>;
  stageCredential?: (
    credentialRef: string,
    config: ProviderConfig,
  ) => Promise<void>;
  persistConnection?: (connection: Connection | null) => Promise<void>;
};

function isProviderId(value: unknown): value is ProviderId {
  return (
    typeof value === 'string' &&
    [
      'google-drive',
      'dropbox',
      'onedrive',
      'box',
      'nextcloud',
      'webdav',
      'hetzner',
      'amazon-s3',
      'cloudflare-r2',
      'backblaze-b2',
      'wasabi',
      'minio-custom',
      'folder',
    ].includes(value)
  );
}

function parseConnection(raw: string | null): Connection | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Connection>;
    const accountName = value.accountName;
    if (
      value.version !== 2 ||
      !isProviderId(value.provider) ||
      (accountName !== undefined &&
        (typeof accountName !== 'string' || accountName.length === 0)) ||
      ![
        value.id,
        value.accountId,
        value.accountLabel,
        value.credentialRef,
        value.destinationId,
      ].every(field => typeof field === 'string' && field.length > 0)
    )
      return null;
    const connection: Connection = {
      version: 2,
      id: value.id as string,
      provider: value.provider,
      accountId: value.accountId as string,
      accountLabel: value.accountLabel as string,
      credentialRef: value.credentialRef as string,
      destinationId: value.destinationId as string,
    };
    if (typeof accountName === 'string') connection.accountName = accountName;
    return connection;
  } catch {
    return null;
  }
}

async function readConnectionUnsafe(): Promise<Connection | null> {
  const credentials = await Keychain.getGenericPassword({
    service: CONNECTION_SERVICE,
  });
  if (!credentials) return null;
  return parseConnection(credentials.password);
}

export async function readConnection(): Promise<Connection | null> {
  return serializeConnection(readConnectionUnsafe);
}

async function writeConnectionUnsafe(
  connection: Connection | null,
): Promise<void> {
  if (connection === null) {
    await Keychain.resetGenericPassword({ service: CONNECTION_SERVICE });
    return;
  }
  const parsed = parseConnection(JSON.stringify(connection));
  if (!parsed) throw new Error('Connection is invalid');
  await Keychain.setGenericPassword(
    'hushvault-connection',
    JSON.stringify(parsed),
    { service: CONNECTION_SERVICE },
  );
}

export async function writeConnection(
  connection: Connection | null,
): Promise<void> {
  return serializeConnection(() => writeConnectionUnsafe(connection));
}

export const loadConnection = readConnection;
export const saveConnection = writeConnection;

function parseBackupDestinationState(
  raw: string | null,
): BackupDestinationState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<BackupDestinationState>;
    const startsAfter = value.startsAfter;
    const generation = value.generation;
    if (
      typeof value.connectionId !== 'string' ||
      value.connectionId.length === 0 ||
      typeof startsAfter !== 'number' ||
      !Number.isInteger(startsAfter) ||
      startsAfter < -1 ||
      typeof generation !== 'number' ||
      !Number.isInteger(generation) ||
      generation < 1
    )
      return null;
    return {
      connectionId: value.connectionId,
      startsAfter,
      generation,
    };
  } catch {
    return null;
  }
}

async function readBackupDestinationStateUnsafe(): Promise<BackupDestinationState | null> {
  const credentials = await Keychain.getGenericPassword({
    service: BACKUP_DESTINATION_SERVICE,
  });
  return credentials ? parseBackupDestinationState(credentials.password) : null;
}

export async function readBackupDestinationState(): Promise<BackupDestinationState | null> {
  return serializeConnection(readBackupDestinationStateUnsafe);
}

export async function writeBackupDestinationState(
  state: BackupDestinationState,
): Promise<void> {
  return serializeConnection(async () => {
    const parsed = parseBackupDestinationState(JSON.stringify(state));
    if (!parsed) throw new Error('Backup destination state is invalid');
    const current = await readBackupDestinationStateUnsafe();
    if (current && parsed.generation < current.generation)
      throw new Error('Backup destination generation cannot go backwards');
    await Keychain.setGenericPassword(
      'hushvault-backup-destination',
      JSON.stringify(parsed),
      { service: BACKUP_DESTINATION_SERVICE },
    );
  });
}

export async function clearBackupDestinationState(): Promise<void> {
  return serializeConnection(async () => {
    await Keychain.resetGenericPassword({
      service: BACKUP_DESTINATION_SERVICE,
    });
  });
}

export async function stageCredential(
  credentialRef: string,
  config: ProviderConfig,
): Promise<void> {
  if (!credentialRef) throw new Error('Credential reference is invalid');
  await Keychain.setGenericPassword(credentialRef, JSON.stringify(config), {
    service: credentialService(credentialRef),
  });
}

export async function readCredential(
  credentialRef: string,
): Promise<ProviderConfig | null> {
  const current = await Keychain.getGenericPassword({
    service: credentialService(credentialRef),
  });
  if (current === false) return null;
  try {
    return JSON.parse(current.password) as ProviderConfig;
  } catch {
    return null;
  }
}

export async function removeCredential(credentialRef: string): Promise<void> {
  await Keychain.resetGenericPassword({
    service: credentialService(credentialRef),
  });
}

function parsePendingGoogleRevokes(
  raw: string | null,
): PendingProviderRevoke[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const values = Array.isArray(parsed) ? parsed : [parsed];
    return values.flatMap(value => {
      if (!value || typeof value !== 'object') return [];
      const candidate = value as Partial<PendingProviderRevoke>;
      if (
        candidate.provider !== 'google-drive' ||
        typeof candidate.accountId !== 'string' ||
        candidate.accountId.length === 0 ||
        typeof candidate.accountName !== 'string' ||
        candidate.accountName.length === 0
      )
        return [];
      const record: PendingProviderRevoke = {
        provider: 'google-drive',
        accountId: candidate.accountId,
        accountName: candidate.accountName,
      };
      for (const field of [
        'connectionId',
        'credentialRef',
        'destinationId',
      ] as const) {
        if (typeof candidate[field] === 'string' && candidate[field].length > 0)
          record[field] = candidate[field];
      }
      return [record];
    });
  } catch {
    return [];
  }
}

async function readPendingGoogleRevokesUnsafe(): Promise<
  PendingProviderRevoke[]
> {
  const stored = await Keychain.getGenericPassword({
    service: PENDING_REVOKE_SERVICE,
  });
  return stored ? parsePendingGoogleRevokes(stored.password) : [];
}

export async function readPendingGoogleRevokes(): Promise<
  PendingProviderRevoke[]
> {
  return serializeConnection(readPendingGoogleRevokesUnsafe);
}

export async function readPendingGoogleRevoke(): Promise<PendingProviderRevoke | null> {
  const records = await readPendingGoogleRevokes();
  return records[0] ?? null;
}

function samePendingGoogleRevoke(
  left: PendingProviderRevoke,
  right: PendingProviderRevoke,
): boolean {
  return (
    left.provider === right.provider &&
    left.accountId === right.accountId &&
    left.accountName === right.accountName &&
    left.connectionId === right.connectionId &&
    left.credentialRef === right.credentialRef &&
    left.destinationId === right.destinationId
  );
}

export async function writePendingGoogleRevoke(
  record: PendingProviderRevoke,
): Promise<void> {
  const minimal: PendingProviderRevoke = {
    provider: 'google-drive',
    accountId: record.accountId,
    accountName: record.accountName,
    ...(record.connectionId ? { connectionId: record.connectionId } : {}),
    ...(record.credentialRef ? { credentialRef: record.credentialRef } : {}),
    ...(record.destinationId ? { destinationId: record.destinationId } : {}),
  };
  if (parsePendingGoogleRevokes(JSON.stringify(minimal)).length !== 1)
    throw new Error('Pending Google revoke is invalid');
  return serializeConnection(async () => {
    const current = await readPendingGoogleRevokesUnsafe();
    const next = current.some(item => samePendingGoogleRevoke(item, minimal))
      ? current
      : [...current, minimal];
    await Keychain.setGenericPassword(
      'hushvault-pending-revoke',
      JSON.stringify(next),
      { service: PENDING_REVOKE_SERVICE },
    );
  });
}

export async function clearPendingGoogleRevoke(
  record?: PendingProviderRevoke,
): Promise<void> {
  return serializeConnection(async () => {
    if (!record) {
      await Keychain.resetGenericPassword({ service: PENDING_REVOKE_SERVICE });
      return;
    }
    const current = await readPendingGoogleRevokesUnsafe();
    const next = current.filter(item => !samePendingGoogleRevoke(item, record));
    if (next.length === 0)
      await Keychain.resetGenericPassword({ service: PENDING_REVOKE_SERVICE });
    else
      await Keychain.setGenericPassword(
        'hushvault-pending-revoke',
        JSON.stringify(next),
        { service: PENDING_REVOKE_SERVICE },
      );
  });
}

export async function writeConnectionIfCurrent(
  expected: Connection | null,
  next: Connection | null,
): Promise<boolean> {
  return serializeConnection(async () => {
    const current = await readConnectionUnsafe();
    if (JSON.stringify(current) !== JSON.stringify(expected)) return false;
    await writeConnectionUnsafe(next);
    return true;
  });
}

function digest(value: string): string {
  return bytesToBase64(sha256(textToBytes(value)))
    .replace(/\+/g, '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function manualProviderAndDestination(config: ProviderConfig): {
  provider: ProviderId;
  destinationId: string;
} | null {
  if (config.type === 'webdav') {
    const endpoint = new URL(config.webdav.endpoint);
    if (!['http:', 'https:'].includes(endpoint.protocol))
      throw new Error('Manual provider endpoint is invalid');
    if (!config.webdav.username || !config.webdav.appPassword)
      throw new Error('Manual provider credentials are missing');
    return { provider: 'webdav', destinationId: endpoint.toString() };
  }
  if (config.type === 's3') {
    const endpoint = new URL(config.s3.endpoint);
    if (!['http:', 'https:'].includes(endpoint.protocol))
      throw new Error('Manual provider endpoint is invalid');
    if (
      !config.s3.bucket ||
      !config.s3.region ||
      !config.s3.accessKeyId ||
      !config.s3.secretAccessKey
    )
      throw new Error('Manual provider configuration is incomplete');
    return {
      provider: config.s3.preset ?? 'amazon-s3',
      destinationId: JSON.stringify([endpoint.toString(), config.s3.bucket]),
    };
  }
  if (config.type === 'encrypted-folder') {
    if (!config.encryptedFolder.directory)
      throw new Error('Folder destination is missing');
    return {
      provider: 'folder',
      destinationId: config.encryptedFolder.directory,
    };
  }
  return null;
}

export async function connectionForManualConfig(
  config: ProviderConfig,
): Promise<Connection> {
  const destination = manualProviderAndDestination(config);
  if (!destination) throw new Error('OAuth provider requires reconnect');
  const identity = `${destination.provider}:${destination.destinationId}`;
  const suffix = digest(identity);
  return {
    version: 2,
    id: `legacy-${suffix}`,
    provider: destination.provider,
    accountId: 'manual',
    accountLabel: 'Manual storage',
    credentialRef: `legacy-${suffix}`,
    destinationId: destination.destinationId,
  };
}

function oauthProvider(
  config: ProviderConfig,
): 'google-drive' | 'dropbox' | 'onedrive' | 'box' | null {
  if (
    config.type === 'google-drive' ||
    config.type === 'dropbox' ||
    config.type === 'onedrive' ||
    config.type === 'box'
  )
    return config.type;
  return null;
}

export class MigrationRecoveryError extends Error {
  readonly recoveryNeeded = true;
  readonly originalError: unknown;
  readonly rollbackError: unknown;

  constructor(originalError: unknown, rollbackError: unknown) {
    super('Provider migration needs recovery before it can continue');
    this.name = 'MigrationRecoveryError';
    this.originalError = originalError;
    this.rollbackError = rollbackError;
  }
}

function sameConnection(
  left: Connection | null | undefined,
  right: Connection | null | undefined,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

async function rollbackMigration(
  existing: Connection | null,
  candidate: Connection,
  persist: (connection: Connection | null) => Promise<void>,
  originalError: unknown,
  read: () => Promise<Connection | null> = readConnection,
  remove: (credentialRef: string) => Promise<void> = removeCredential,
): Promise<never> {
  let current: Connection | null;
  try {
    current = await read();
  } catch (readError) {
    throw new MigrationRecoveryError(originalError, readError);
  }

  if (sameConnection(current, candidate)) {
    try {
      await persist(existing);
      const restored = await read();
      if (!sameConnection(restored, existing))
        throw new Error('Restored connection did not match its snapshot');
      current = restored;
    } catch (rollbackError) {
      throw new MigrationRecoveryError(originalError, rollbackError);
    }
  } else if (!sameConnection(current, existing)) {
    throw new MigrationRecoveryError(
      originalError,
      new Error('A newer connection changed during migration'),
    );
  }

  if (
    sameConnection(current, existing) &&
    candidate.credentialRef !== existing?.credentialRef
  ) {
    try {
      await remove(candidate.credentialRef);
    } catch (cleanupError) {
      throw new MigrationRecoveryError(originalError, cleanupError);
    }
  }
  throw originalError;
}

export async function migrateLegacyProviderConfig(
  config: ProviderConfig,
  deps: LegacyMigrationDependencies = {},
): Promise<LegacyMigrationResult> {
  const run = async (): Promise<LegacyMigrationResult> => {
    if (config.type === 'none') return { kind: 'not-needed' };
    const provider = oauthProvider(config);
    if (provider)
      return {
        kind: 'reconnect-required',
        provider,
        reason: 'stable-account-id-required',
      };

    const connection = await (deps.validateManual ?? connectionForManualConfig)(
      config,
    );
    const existing = await (deps.persistConnection
      ? readConnection
      : readConnectionUnsafe)();
    const candidate =
      existing?.credentialRef === connection.credentialRef
        ? {
            ...connection,
            id: `${connection.id}-${digest(
              bytesToBase64(secureRandomBytes(18)),
            )}`,
            credentialRef: `${connection.credentialRef}-${digest(
              bytesToBase64(secureRandomBytes(18)),
            )}`,
          }
        : connection;
    const stage = deps.stageCredential ?? stageCredential;
    const persist = deps.persistConnection ?? writeConnectionUnsafe;
    try {
      await stage(candidate.credentialRef, config);
      await persist(candidate);
      return { kind: 'migrated', connection: candidate };
    } catch (error) {
      return rollbackMigration(
        existing,
        candidate,
        persist,
        error,
        deps.persistConnection ? readConnection : readConnectionUnsafe,
        deps.persistConnection ? removeCredential : removeCredential,
      );
    }
  };

  return deps.persistConnection ? run() : serializeConnection(run);
}
