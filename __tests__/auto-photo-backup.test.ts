import {
  queueAutomaticPhotoBackup,
  type AutomaticPhotoBackupInput,
  type EncryptedFileReference,
} from '../src/backup/autoPhotoBackup';
import type { PreparedBatch } from '../src/backup/contracts';

const snapshot = {
  key: 'snapshots/current',
  uri: 'file:///private/ciphertext/snapshot',
  length: 20,
  ciphertextDigest: 'snapshot-digest',
};

function reference(
  overrides: Partial<EncryptedFileReference> = {},
): EncryptedFileReference {
  return {
    itemId: 'photo-1',
    revisionId: 'revision-1',
    sequence: 11,
    kind: 'photo',
    reason: 'import',
    key: 'objects/photo-1',
    uri: 'file:///private/ciphertext/photo-1',
    length: 42,
    ciphertextDigest: 'photo-digest',
    ...overrides,
  } as EncryptedFileReference;
}

function input(
  nativeQueue: AutomaticPhotoBackupInput['nativeQueue'],
  references: ReadonlyArray<EncryptedFileReference>,
): AutomaticPhotoBackupInput {
  return {
    repository: {
      listItems: async () => [
        {
          id: 'photo-1',
          name: 'private.jpg',
          mimeType: 'image/jpeg',
          size: 40,
          importedAt: '2026-09-16T00:00:00.000Z',
          digest: 'manifest-digest',
        },
        {
          id: 'video-1',
          name: 'private.mp4',
          mimeType: 'video/mp4',
          size: 80,
          importedAt: '2026-09-16T00:00:00.000Z',
          digest: 'video-manifest-digest',
        },
      ],
    } as AutomaticPhotoBackupInput['repository'],
    destinationEpoch: { connectionId: 'connection-1', startsAfter: 10 },
    encryptedFileReferences: references,
    snapshot,
    generation: 2,
    nativeQueue,
  };
}

function queueSpy() {
  const batches: PreparedBatch[] = [];
  return {
    batches,
    enqueue: async (batch: PreparedBatch) => {
      batches.push(batch);
    },
    cancel: async (_connectionId: string) => undefined,
    status: async () => [],
  };
}

test('queues only post-epoch photo ciphertext references', async () => {
  const native = queueSpy();
  const result = await queueAutomaticPhotoBackup(
    input(native, [
      reference(),
      reference({ itemId: 'photo-old', sequence: 10 }),
      reference({ itemId: 'video-1', kind: 'video' }),
      reference({
        itemId: 'photo-1',
        kind: 'video',
        revisionId: 'video-revision',
      }),
    ]),
  );

  expect(result.photoCount).toBe(1);
  expect(native.batches).toHaveLength(1);
  expect(native.batches[0].blobs).toEqual([
    {
      key: 'objects/photo-1',
      uri: 'file:///private/ciphertext/photo-1',
      length: 42,
      ciphertextDigest: 'photo-digest',
    },
  ]);
  expect(JSON.stringify(native.batches[0])).not.toMatch(
    /private\.jpg|private\.mp4|plaintext|password|vaultKey/i,
  );
});

test('supports nested encrypted references while stripping metadata', async () => {
  const native = queueSpy();
  const nested = reference({
    ciphertext: {
      key: 'objects/photo-nested',
      uri: 'file:///private/ciphertext/photo-nested',
      length: 55,
      ciphertextDigest: 'nested-digest',
    },
  });

  const result = await queueAutomaticPhotoBackup(input(native, [nested]));

  expect(result.batch?.blobs[0]).toEqual({
    key: 'objects/photo-nested',
    uri: 'file:///private/ciphertext/photo-nested',
    length: 55,
    ciphertextDigest: 'nested-digest',
  });
});

test('requires a configured destination epoch', async () => {
  const native = queueSpy();
  await expect(
    queueAutomaticPhotoBackup({
      ...input(native, [reference()]),
      destinationEpoch: null,
    }),
  ).rejects.toThrow('configured backup destination');
  expect(native.batches).toHaveLength(0);
});

test('deduplicates repeated automatic triggers through the shared queue facade', async () => {
  const native = queueSpy();
  const first = input(native, [reference()]);
  await queueAutomaticPhotoBackup(first);
  await queueAutomaticPhotoBackup(first);

  expect(native.batches).toHaveLength(1);
});

test('does not enqueue when there are no eligible photos', async () => {
  const native = queueSpy();
  const result = await queueAutomaticPhotoBackup(
    input(native, [reference({ sequence: 10 })]),
  );

  expect(result).toEqual({ batch: null, photoCount: 0 });
  expect(native.batches).toHaveLength(0);
});
