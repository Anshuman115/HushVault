import {
  backgroundBackupProviderSupported,
  prepareAutomaticPhotoBackup,
} from '../src/backup/automaticBackup';
import type {
  NativeBackupQueueFacade,
  PreparedBatch,
} from '../src/backup/contracts';
import {
  PrivateFileSystem,
  VaultRepository,
} from '../src/repositories/VaultRepository';
import { createVault } from '../src/crypto/vault';
import { textToBytes } from '../src/crypto/encoding';

class MemoryFiles implements PrivateFileSystem {
  readonly files = new Map<string, string>();

  async ensureVault(): Promise<void> {}

  async writeTextAtomic(path: string, content: string): Promise<void> {
    this.files.set(path, content);
  }

  async readText(path: string): Promise<string> {
    const content = this.files.get(path);
    if (content === undefined) throw new Error('File was not found');
    return content;
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }

  async delete(path: string): Promise<void> {
    this.files.delete(path);
  }

  fileUri(path: string): string {
    return `file:///private/${path}`;
  }
}

test('marks only the native folder transport as background-capable', () => {
  expect(backgroundBackupProviderSupported('folder')).toBe(true);
  expect(backgroundBackupProviderSupported('google-drive')).toBe(false);
  expect(backgroundBackupProviderSupported('s3')).toBe(false);
});

function queueSpy() {
  const batches: PreparedBatch[] = [];
  const queue: NativeBackupQueueFacade = {
    enqueue: async batch => {
      batches.push(batch);
    },
    cancel: async () => undefined,
    status: async () => [],
  };
  return { queue, batches };
}

test('prepares imported photos as ciphertext-only Android backup batches', async () => {
  const { vaultKey } = await createVault('automatic backup integration');
  const files = new MemoryFiles();
  const repository = new VaultRepository(files, vaultKey);
  const photo = await repository.importBytes({
    name: 'private.jpg',
    mimeType: 'image/jpeg',
    bytes: textToBytes('photo bytes'),
  });
  await repository.importBytes({
    name: 'private.mp4',
    mimeType: 'video/mp4',
    bytes: textToBytes('video bytes'),
  });
  const { queue, batches } = queueSpy();

  const result = await prepareAutomaticPhotoBackup({
    repository,
    destinationEpoch: { connectionId: 'connection-1', startsAfter: -1 },
    generation: 1,
    nativeQueue: queue,
  });

  expect(result.photoCount).toBe(1);
  expect(batches).toHaveLength(1);
  expect(batches[0].blobs).toHaveLength(1);
  expect(batches[0].blobs[0].uri).toMatch(/^file:/);
  expect(JSON.stringify(batches[0])).not.toMatch(
    /private\.jpg|private\.mp4|photo bytes|video bytes|vaultKey|password/i,
  );
  expect(batches[0].snapshot.uri).toMatch(/^file:/);
  const snapshotPayload = [...files.files.entries()].find(([path]) =>
    path.startsWith('backups/'),
  )?.[1];
  expect(snapshotPayload).toBeTruthy();
  expect(snapshotPayload).not.toContain('private.jpg');
  expect(snapshotPayload).not.toContain('photo bytes');
  expect(await repository.listItems()).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: photo.item.id })]),
  );
});

test('does not prepare a batch when the destination epoch has no new photos', async () => {
  const { vaultKey } = await createVault('automatic backup epoch');
  const repository = new VaultRepository(new MemoryFiles(), vaultKey);
  await repository.importBytes({
    name: 'old.jpg',
    mimeType: 'image/jpeg',
    bytes: textToBytes('old photo'),
  });
  const { queue, batches } = queueSpy();

  await expect(
    prepareAutomaticPhotoBackup({
      repository,
      destinationEpoch: { connectionId: 'connection-2', startsAfter: 1 },
      generation: 2,
      nativeQueue: queue,
    }),
  ).resolves.toEqual({ batch: null, photoCount: 0 });
  expect(batches).toHaveLength(0);
});

test('repeated unlock preparation keeps the same batch and snapshot identity', async () => {
  const { vaultKey } = await createVault('automatic backup idempotency');
  const repository = new VaultRepository(new MemoryFiles(), vaultKey);
  await repository.importBytes({
    name: 'same-photo.jpg',
    mimeType: 'image/jpeg',
    bytes: textToBytes('same photo'),
  });
  const first = queueSpy();
  const second = queueSpy();
  const input = {
    repository,
    destinationEpoch: { connectionId: 'connection-1', startsAfter: -1 },
    generation: 1,
  } as const;

  const firstResult = await prepareAutomaticPhotoBackup({
    ...input,
    nativeQueue: first.queue,
  });
  const secondResult = await prepareAutomaticPhotoBackup({
    ...input,
    nativeQueue: second.queue,
  });

  expect(secondResult.batch?.id).toBe(firstResult.batch?.id);
  expect(secondResult.batch?.snapshot.key).toBe(
    firstResult.batch?.snapshot.key,
  );
});
