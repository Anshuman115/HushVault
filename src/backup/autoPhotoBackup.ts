import type { VaultRepository } from '../repositories/VaultRepository';
import { textToBytes } from '../crypto/encoding';
import { digestBytes } from '../crypto/vault';
import type {
  CiphertextReference,
  DestinationEpoch,
  NativeBackupQueueFacade,
  PreparedBatch,
  RevisionEvent,
} from './contracts';
import { routeRevision } from './policy';
import { prepareBatch } from './prepareBatch';
import { createBackupQueue } from '../platform/backupQueue';

/** Revision metadata paired with an encrypted, app-private file reference. */
export type EncryptedFileReference = RevisionEvent &
  (
    | {
        ciphertext: CiphertextReference;
      }
    | CiphertextReference
  );

export type AutomaticPhotoBackupInput = {
  repository: Pick<VaultRepository, 'listItems'>;
  destinationEpoch?: DestinationEpoch | null;
  encryptedFileReferences: ReadonlyArray<EncryptedFileReference>;
  snapshot: CiphertextReference;
  generation: number;
  /** Optional stable caller-owned ID. Otherwise one is derived from the inputs. */
  batchId?: string;
  nativeQueue: NativeBackupQueueFacade;
};

export type AutomaticPhotoBackupResult = {
  batch: PreparedBatch | null;
  photoCount: number;
};

const queueByNativeFacade = new WeakMap<
  NativeBackupQueueFacade,
  NativeBackupQueueFacade
>();

function queueFor(
  nativeQueue: NativeBackupQueueFacade,
): NativeBackupQueueFacade {
  const existing = queueByNativeFacade.get(nativeQueue);
  if (existing) return existing;
  const queue = createBackupQueue(nativeQueue);
  queueByNativeFacade.set(nativeQueue, queue);
  return queue;
}

function isPhotoMimeType(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

function ciphertextFrom(
  reference: EncryptedFileReference,
): CiphertextReference {
  if ('ciphertext' in reference) {
    return {
      key: reference.ciphertext.key,
      uri: reference.ciphertext.uri,
      length: reference.ciphertext.length,
      ciphertextDigest: reference.ciphertext.ciphertextDigest,
    };
  }
  return {
    key: reference.key,
    uri: reference.uri,
    length: reference.length,
    ciphertextDigest: reference.ciphertextDigest,
  };
}

function stableBatchId(
  epoch: DestinationEpoch,
  generation: number,
  references: ReadonlyArray<EncryptedFileReference>,
): string {
  const material = [
    epoch.connectionId,
    String(generation),
    ...references.map(reference => {
      const ciphertext = ciphertextFrom(reference);
      return [
        reference.itemId,
        reference.revisionId,
        String(reference.sequence),
        ciphertext.key,
        ciphertext.ciphertextDigest,
      ].join(':');
    }),
  ].join('|');
  const digest = digestBytes(textToBytes(material));
  return `photo-${digest}`
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
    .slice(0, 120);
}

function validateEpoch(epoch: DestinationEpoch): void {
  if (
    typeof epoch.connectionId !== 'string' ||
    epoch.connectionId.length === 0 ||
    !Number.isInteger(epoch.startsAfter) ||
    epoch.startsAfter < -1
  ) {
    throw new Error('A configured backup destination is required');
  }
}

function asRevisionEvent(reference: EncryptedFileReference): RevisionEvent {
  return {
    sequence: reference.sequence,
    itemId: reference.itemId,
    revisionId: reference.revisionId,
    kind: reference.kind,
    reason: reference.reason,
  };
}

/**
 * Queues only eligible photo revisions added after the configured destination
 * epoch. Every queued blob is reduced to a ciphertext-only reference.
 */
export async function queueAutomaticPhotoBackup(
  input: AutomaticPhotoBackupInput,
): Promise<AutomaticPhotoBackupResult> {
  const epoch = input.destinationEpoch;
  if (!epoch) throw new Error('A configured backup destination is required');
  validateEpoch(epoch);

  const items = await input.repository.listItems();
  const photoIds = new Set(
    items.filter(item => isPhotoMimeType(item.mimeType)).map(item => item.id),
  );
  const eligible = input.encryptedFileReferences
    .filter(reference => reference.kind === 'photo')
    .filter(reference => photoIds.has(reference.itemId))
    .filter(
      reference =>
        routeRevision(asRevisionEvent(reference), epoch, false) ===
        epoch.connectionId,
    )
    .slice()
    .sort((left, right) => {
      const itemOrder = left.itemId.localeCompare(right.itemId);
      if (itemOrder !== 0) return itemOrder;
      return left.revisionId.localeCompare(right.revisionId);
    });

  if (eligible.length === 0) return { batch: null, photoCount: 0 };

  const blobs = eligible.map(ciphertextFrom);
  const batch = prepareBatch({
    id: input.batchId ?? stableBatchId(epoch, input.generation, eligible),
    connectionId: epoch.connectionId,
    generation: input.generation,
    blobs,
    snapshot: ciphertextFromSnapshot(input.snapshot),
  });
  await queueFor(input.nativeQueue).enqueue(batch);
  return { batch, photoCount: eligible.length };
}

function ciphertextFromSnapshot(
  snapshot: CiphertextReference,
): CiphertextReference {
  return {
    key: snapshot.key,
    uri: snapshot.uri,
    length: snapshot.length,
    ciphertextDigest: snapshot.ciphertextDigest,
  };
}

/** Descriptive alias for callers that want the preparation-and-queue behavior. */
export const prepareAndQueueAutomaticPhotoBackup = queueAutomaticPhotoBackup;
