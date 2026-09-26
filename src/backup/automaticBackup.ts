import type { NativeBackupQueueFacade } from './contracts';
import type { DestinationEpoch } from './contracts';
import { routeRevision } from './policy';
import {
  queueAutomaticPhotoBackup,
  type AutomaticPhotoBackupResult,
  type EncryptedFileReference,
} from './autoPhotoBackup';
import type { VaultRepository } from '../repositories/VaultRepository';
import { getNativeBackupQueue } from '../platform/backupQueue';
import { loadProviderConfig } from '../platform/providerConfig';
import {
  connectionForManualConfig,
  readBackupDestinationState,
  readConnection,
  clearBackupDestinationState,
  writeBackupDestinationState,
  writeConnection,
} from '../providers/connectionStore';
import type { ProviderConfig } from '../domain/providerConfig';

const BACKGROUND_BACKUP_PROVIDERS = new Set(['folder']);

export function backgroundBackupProviderSupported(provider: string): boolean {
  return BACKGROUND_BACKUP_PROVIDERS.has(provider);
}

export type AutomaticBackupRepository = Pick<
  VaultRepository,
  | 'listItems'
  | 'getEncryptedFileReferences'
  | 'createEncryptedBackupSnapshot'
  | 'getRevisionSequence'
>;

export type AutomaticBackupInput = {
  repository: AutomaticBackupRepository;
  destinationEpoch: DestinationEpoch;
  generation: number;
  nativeQueue: NativeBackupQueueFacade;
};

function eligiblePhotoReferences(
  items: Awaited<ReturnType<AutomaticBackupRepository['listItems']>>,
  references: ReadonlyArray<EncryptedFileReference>,
  epoch: DestinationEpoch,
): EncryptedFileReference[] {
  const photoIds = new Set(
    items
      .filter(item => item.mimeType.startsWith('image/'))
      .map(item => item.id),
  );
  return references.filter(
    reference =>
      reference.kind === 'photo' &&
      photoIds.has(reference.itemId) &&
      routeRevision(reference, epoch, false) === epoch.connectionId,
  );
}

function oauthConnectionMatchesConfig(
  connection: NonNullable<Awaited<ReturnType<typeof readConnection>>>,
  config: ProviderConfig,
): boolean {
  if (config.type === 'google-drive')
    return (
      connection.provider === 'google-drive' &&
      Boolean(config.googleDrive.connectionId) &&
      connection.id === config.googleDrive.connectionId &&
      connection.destinationId === config.googleDrive.folderId
    );
  if (config.type === 'dropbox')
    return (
      connection.provider === 'dropbox' &&
      connection.destinationId === (config.dropbox.rootPath ?? '/')
    );
  if (config.type === 'onedrive')
    return (
      connection.provider === 'onedrive' &&
      connection.destinationId === config.onedrive.rootPath
    );
  if (config.type === 'box')
    return (
      connection.provider === 'box' &&
      connection.destinationId === config.box.folderId
    );
  return false;
}

export async function prepareAutomaticPhotoBackup(
  input: AutomaticBackupInput,
): Promise<AutomaticPhotoBackupResult> {
  const [items, references] = await Promise.all([
    input.repository.listItems(),
    input.repository.getEncryptedFileReferences(),
  ]);
  const eligible = eligiblePhotoReferences(
    items,
    references,
    input.destinationEpoch,
  );
  if (eligible.length === 0) return { batch: null, photoCount: 0 };

  const snapshot = await input.repository.createEncryptedBackupSnapshot(
    input.destinationEpoch.connectionId,
    input.generation,
    eligible,
  );
  return queueAutomaticPhotoBackup({
    repository: input.repository,
    destinationEpoch: input.destinationEpoch,
    encryptedFileReferences: references,
    snapshot,
    generation: input.generation,
    nativeQueue: input.nativeQueue,
  });
}

export type ConfiguredAutomaticBackupResult = AutomaticPhotoBackupResult & {
  status: 'queued' | 'no-new-photos' | 'not-configured' | 'unavailable';
  message?: string;
};

/**
 * Reconciles the active provider with its encrypted destination epoch, then
 * prepares and queues photo ciphertext while the vault is unlocked.
 */
export async function queueConfiguredAutomaticPhotoBackup(input: {
  repository: AutomaticBackupRepository;
  nativeQueue?: NativeBackupQueueFacade;
}): Promise<ConfiguredAutomaticBackupResult> {
  if (
    typeof input.repository.getEncryptedFileReferences !== 'function' ||
    typeof input.repository.createEncryptedBackupSnapshot !== 'function' ||
    typeof input.repository.getRevisionSequence !== 'function'
  ) {
    return {
      status: 'unavailable',
      batch: null,
      photoCount: 0,
      message: 'Automatic photo backup is unavailable in this app build.',
    };
  }

  let nativeQueue: NativeBackupQueueFacade;
  try {
    nativeQueue = input.nativeQueue ?? getNativeBackupQueue();
  } catch (error) {
    return {
      status: 'unavailable',
      batch: null,
      photoCount: 0,
      message:
        error instanceof Error
          ? error.message
          : 'Automatic photo backup is unavailable on this device.',
    };
  }

  const config = await loadProviderConfig();
  let connection = await readConnection();
  if (config.type === 'none') {
    connection = null;
  } else if (
    config.type === 'webdav' ||
    config.type === 's3' ||
    config.type === 'encrypted-folder'
  ) {
    const configured = await connectionForManualConfig(config);
    if (
      !connection ||
      connection.id !== configured.id ||
      connection.destinationId !== configured.destinationId
    ) {
      await writeConnection(configured);
      connection = configured;
    }
  } else if (!connection || !oauthConnectionMatchesConfig(connection, config)) {
    return {
      status: 'unavailable',
      batch: null,
      photoCount: 0,
      message: 'Reconnect the backup provider before automatic backup can run.',
    };
  }

  const previous = await readBackupDestinationState();
  if (!connection) {
    if (previous) await nativeQueue.cancel(previous.connectionId);
    if (previous) await clearBackupDestinationState();
    return { status: 'not-configured', batch: null, photoCount: 0 };
  }

  if (!backgroundBackupProviderSupported(connection.provider)) {
    if (previous && previous.connectionId !== connection.id)
      await nativeQueue.cancel(previous.connectionId);
    return {
      status: 'unavailable',
      batch: null,
      photoCount: 0,
      message:
        'Automatic photo backup is unavailable until this provider has Android background access.',
    };
  }

  let epoch = previous;
  if (!epoch || epoch.connectionId !== connection.id) {
    if (previous) await nativeQueue.cancel(previous.connectionId);
    epoch = {
      connectionId: connection.id,
      startsAfter: previous ? await input.repository.getRevisionSequence() : -1,
      generation: (previous?.generation ?? 0) + 1,
    };
    await writeBackupDestinationState(epoch);
  }

  const result = await prepareAutomaticPhotoBackup({
    repository: input.repository,
    destinationEpoch: epoch,
    generation: epoch.generation,
    nativeQueue,
  });
  return result.photoCount === 0
    ? { ...result, status: 'no-new-photos' }
    : { ...result, status: 'queued' };
}
