import { ProviderConfig } from '../domain/providerConfig';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToBase64, textToBytes } from '../crypto/encoding';
import { secureRandomBytes } from '../crypto/random';
import { Connection, PendingProviderRevoke } from './contracts';

type LegacyMigrationResult =
  | { kind: 'not-needed' }
  | {
      kind: 'reconnect-required';
      provider: 'google-drive' | 'dropbox' | 'onedrive' | 'box';
      reason: 'stable-account-id-required';
    }
  | { kind: 'migrated'; connection: Connection };

type LegacyMigrationDependencies = {
  validateManual?: (config: ProviderConfig) => Promise<Connection>;
  stageCredential?: (
    credentialRef: string,
    config: ProviderConfig,
  ) => Promise<void>;
  persistConnection?: (connection: Connection | null) => Promise<void>;
};

export const PROVIDER_RECONNECT_REQUIRED_EVENT =
  'hushvault:provider-reconnect-required';
export const LEGACY_PROVIDER_CONFIG_KEY = 'veilbox.provider-config';
export const PENDING_REVOKE_KEY = 'veilbox.pending-provider-revoke';
export const BACKUP_DESTINATION_STATE_KEY = 'hushvault.backup-destination';

export type BackupDestinationState = {
  connectionId: string;
  startsAfter: number;
  generation: number;
};

let connection: Connection | null = null;
const credentials = new Map<string, ProviderConfig>();
let reconnectRequired = false;
let pendingGoogleRevokes: PendingProviderRevoke[] = [];
let backupDestinationState: BackupDestinationState | null = null;
let connectionQueue = Promise.resolve();

function serializeConnection<T>(action: () => Promise<T>): Promise<T> {
  const next = connectionQueue.then(action, action);
  connectionQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function cloneConfig(config: ProviderConfig): ProviderConfig {
  return JSON.parse(JSON.stringify(config)) as ProviderConfig;
}

function cloneConnection(value: Connection | null): Connection | null {
  return value ? { ...value } : null;
}

function digest(value: string): string {
  return bytesToBase64(sha256(textToBytes(value)))
    .replace(/\+/g, '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function markReconnectRequired(): void {
  reconnectRequired = true;
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(PROVIDER_RECONNECT_REQUIRED_EVENT));
}

if (typeof localStorage !== 'undefined') {
  if (localStorage.getItem(LEGACY_PROVIDER_CONFIG_KEY) !== null)
    markReconnectRequired();
  localStorage.removeItem(LEGACY_PROVIDER_CONFIG_KEY);
  const pending = localStorage.getItem(PENDING_REVOKE_KEY);
  if (pending) {
    try {
      const parsed = JSON.parse(pending) as unknown;
      const values = Array.isArray(parsed) ? parsed : [parsed];
      pendingGoogleRevokes = values.flatMap(value => {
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
          if (
            typeof candidate[field] === 'string' &&
            candidate[field].length > 0
          )
            record[field] = candidate[field];
        }
        return [record];
      });
    } catch {
      pendingGoogleRevokes = [];
    }
  }
}

async function readConnectionUnsafe(): Promise<Connection | null> {
  return cloneConnection(connection);
}

export async function readConnection(): Promise<Connection | null> {
  return serializeConnection(readConnectionUnsafe);
}

async function writeConnectionUnsafe(next: Connection | null): Promise<void> {
  connection = cloneConnection(next);
}

export async function writeConnection(next: Connection | null): Promise<void> {
  return serializeConnection(() => writeConnectionUnsafe(next));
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

function readBackupDestinationStateUnsafe(): BackupDestinationState | null {
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem(BACKUP_DESTINATION_STATE_KEY);
    if (stored) backupDestinationState = parseBackupDestinationState(stored);
  }
  return backupDestinationState ? { ...backupDestinationState } : null;
}

export async function readBackupDestinationState(): Promise<BackupDestinationState | null> {
  return serializeConnection(async () => readBackupDestinationStateUnsafe());
}

export async function writeBackupDestinationState(
  state: BackupDestinationState,
): Promise<void> {
  return serializeConnection(async () => {
    const parsed = parseBackupDestinationState(JSON.stringify(state));
    if (!parsed) throw new Error('Backup destination state is invalid');
    const current = readBackupDestinationStateUnsafe();
    if (current && parsed.generation < current.generation)
      throw new Error('Backup destination generation cannot go backwards');
    backupDestinationState = parsed;
    if (typeof localStorage !== 'undefined')
      localStorage.setItem(
        BACKUP_DESTINATION_STATE_KEY,
        JSON.stringify(parsed),
      );
  });
}

export async function clearBackupDestinationState(): Promise<void> {
  return serializeConnection(async () => {
    backupDestinationState = null;
    if (typeof localStorage !== 'undefined')
      localStorage.removeItem(BACKUP_DESTINATION_STATE_KEY);
  });
}

export async function stageCredential(
  credentialRef: string,
  config: ProviderConfig,
): Promise<void> {
  credentials.set(credentialRef, cloneConfig(config));
}

export async function removeCredential(credentialRef: string): Promise<void> {
  credentials.delete(credentialRef);
}

export async function readCredential(
  credentialRef: string,
): Promise<ProviderConfig | null> {
  const config = credentials.get(credentialRef);
  return config ? cloneConfig(config) : null;
}

export async function readPendingGoogleRevokes(): Promise<
  PendingProviderRevoke[]
> {
  return serializeConnection(async () =>
    pendingGoogleRevokes.map(record => ({ ...record })),
  );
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
  return serializeConnection(async () => {
    if (
      !pendingGoogleRevokes.some(item => samePendingGoogleRevoke(item, minimal))
    )
      pendingGoogleRevokes = [...pendingGoogleRevokes, minimal];
    if (typeof localStorage !== 'undefined')
      localStorage.setItem(
        PENDING_REVOKE_KEY,
        JSON.stringify(pendingGoogleRevokes),
      );
  });
}

export async function clearPendingGoogleRevoke(
  record?: PendingProviderRevoke,
): Promise<void> {
  return serializeConnection(async () => {
    pendingGoogleRevokes = record
      ? pendingGoogleRevokes.filter(
          item => !samePendingGoogleRevoke(item, record),
        )
      : [];
    if (typeof localStorage !== 'undefined')
      if (pendingGoogleRevokes.length === 0)
        localStorage.removeItem(PENDING_REVOKE_KEY);
      else
        localStorage.setItem(
          PENDING_REVOKE_KEY,
          JSON.stringify(pendingGoogleRevokes),
        );
  });
}

export async function writeConnectionIfCurrent(
  expected: Connection | null,
  next: Connection | null,
): Promise<boolean> {
  return serializeConnection(async () => {
    const current = await readConnectionUnsafe();
    if (!sameConnection(current, expected)) return false;
    await writeConnectionUnsafe(next);
    return true;
  });
}

export function hasReconnectRequired(): boolean {
  return reconnectRequired;
}

export function consumeReconnectRequired(): boolean {
  const value = reconnectRequired;
  reconnectRequired = false;
  return value;
}

export async function connectionForManualConfig(
  config: ProviderConfig,
): Promise<Connection> {
  let provider: Connection['provider'];
  let destinationId: string;
  if (config.type === 'webdav') {
    const endpoint = new URL(config.webdav.endpoint);
    if (!['http:', 'https:'].includes(endpoint.protocol))
      throw new Error('Manual provider endpoint is invalid');
    if (!config.webdav.username || !config.webdav.appPassword)
      throw new Error('Manual provider credentials are missing');
    provider = 'webdav';
    destinationId = endpoint.toString();
  } else if (config.type === 's3') {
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
    provider = config.s3.preset ?? 'amazon-s3';
    destinationId = JSON.stringify([endpoint.toString(), config.s3.bucket]);
  } else if (config.type === 'encrypted-folder') {
    if (!config.encryptedFolder.directory)
      throw new Error('Folder destination is missing');
    provider = 'folder';
    destinationId = config.encryptedFolder.directory;
  } else throw new Error('OAuth provider requires reconnect');

  const suffix = digest(`${provider}:${destinationId}`);
  return {
    version: 2,
    id: `legacy-${suffix}`,
    provider,
    accountId: 'manual',
    accountLabel: 'Manual storage',
    credentialRef: `legacy-${suffix}`,
    destinationId,
  };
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
    if (
      config.type === 'google-drive' ||
      config.type === 'dropbox' ||
      config.type === 'onedrive' ||
      config.type === 'box'
    ) {
      markReconnectRequired();
      return {
        kind: 'reconnect-required',
        provider: config.type,
        reason: 'stable-account-id-required',
      };
    }
    const candidate = await (deps.validateManual ?? connectionForManualConfig)(
      config,
    );
    const existing = deps.persistConnection
      ? await readConnection()
      : connection;
    const stagedCandidate =
      existing?.credentialRef === candidate.credentialRef
        ? {
            ...candidate,
            id: `${candidate.id}-${digest(
              bytesToBase64(secureRandomBytes(18)),
            )}`,
            credentialRef: `${candidate.credentialRef}-${digest(
              bytesToBase64(secureRandomBytes(18)),
            )}`,
          }
        : candidate;
    const stage = deps.stageCredential ?? stageCredential;
    const persist = deps.persistConnection ?? writeConnectionUnsafe;
    try {
      await stage(stagedCandidate.credentialRef, config);
      await persist(stagedCandidate);
      return { kind: 'migrated', connection: stagedCandidate };
    } catch (error) {
      return rollbackMigration(
        existing,
        stagedCandidate,
        persist,
        error,
        deps.persistConnection ? readConnection : readConnectionUnsafe,
        removeCredential,
      );
    }
  };

  return deps.persistConnection ? run() : serializeConnection(run);
}

export const getReconnectRequired = hasReconnectRequired;
