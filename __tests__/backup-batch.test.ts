import { prepareBatch } from '../src/backup/prepareBatch';
import {
  createBackupQueue,
  serializeBackupJob,
} from '../src/platform/backupQueue';
import type { PreparedBatch } from '../src/backup/contracts';

function batch(overrides: Partial<PreparedBatch> = {}): PreparedBatch {
  return prepareBatch({
    id: 'batch-opaque-1',
    connectionId: 'connection-opaque-1',
    generation: 3,
    blobs: [
      {
        key: 'objects/object-opaque-1',
        uri: 'file:///private/ciphertext/object-opaque-1',
        length: 42,
        ciphertextDigest: 'digest-opaque-1',
      },
    ],
    snapshot: {
      key: 'snapshots/snapshot-opaque-1',
      uri: 'file:///private/ciphertext/snapshot-opaque-1',
      length: 84,
      ciphertextDigest: 'digest-opaque-snapshot-1',
    },
    ...overrides,
  });
}

test('prepares a ciphertext-only payload with opaque references', () => {
  const prepared = batch();

  expect(Object.keys(prepared).sort()).toEqual(
    ['blobs', 'connectionId', 'generation', 'id', 'snapshot'].sort(),
  );
  expect(prepared.blobs[0]).toEqual({
    key: 'objects/object-opaque-1',
    uri: 'file:///private/ciphertext/object-opaque-1',
    length: 42,
    ciphertextDigest: 'digest-opaque-1',
  });
  expect(JSON.stringify(prepared)).not.toMatch(
    /private photo|plaintext|password|vaultKey|refreshToken/i,
  );
});

test('drops non-contract fields so serialized jobs contain no secrets', () => {
  const prepared = prepareBatch({
    ...(batch() as unknown as Record<string, unknown>),
    password: 'vault password',
    vaultKey: 'raw vault key',
    refreshToken: 'refresh token',
    blobs: [
      {
        ...(batch().blobs[0] as unknown as Record<string, unknown>),
        plaintext: 'private photo bytes',
        accessToken: 'access token',
      },
    ],
  } as never);
  const serialized = serializeBackupJob(prepared);

  expect(serialized).not.toMatch(
    /password|vaultKey|refreshToken|accessToken|plaintext/i,
  );
  expect(Object.keys(JSON.parse(serialized))).toEqual(
    expect.arrayContaining([
      'id',
      'connectionId',
      'generation',
      'blobs',
      'snapshot',
    ]),
  );
});

test('deduplicates the same batch before handing it to the injected native queue', async () => {
  const enqueued: PreparedBatch[] = [];
  const nativeQueue = {
    enqueue: async (value: PreparedBatch) => {
      enqueued.push(value);
    },
    cancel: async (_connectionId: string) => undefined,
    status: async () => [{ id: 'batch-opaque-1', state: 'queued' }],
  };
  const queue = createBackupQueue(nativeQueue);
  const prepared = batch();

  await Promise.all([
    queue.enqueue(prepared),
    queue.enqueue({ ...prepared, blobs: [...prepared.blobs] }),
  ]);

  expect(enqueued).toHaveLength(1);
  await expect(queue.status()).resolves.toEqual([
    { id: 'batch-opaque-1', state: 'queued' },
  ]);
  await expect(queue.cancel('connection-opaque-1')).resolves.toBeUndefined();
});
