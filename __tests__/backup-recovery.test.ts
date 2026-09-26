import type { BackupStore, BlobSource } from '../src/providers/contracts';
import {
  createObjectEnvelope,
  createVault,
  digestBytes,
  ObjectEnvelope,
} from '../src/crypto/vault';
import { bytesToBase64, textToBytes } from '../src/crypto/encoding';
import { createRecovery, formatRecoveryKey } from '../src/crypto/recovery';
import {
  createManifest,
  writeManifest,
  VaultManifest,
} from '../src/repositories/manifestRepository';
import {
  BackupSnapshot,
  decodeSnapshot,
  encodeSnapshot,
  PreparedSnapshot,
  sourceBytes,
} from '../src/backup/format';
import {
  EmptyVaultTarget,
  restoreSnapshot,
  restoreSnapshotWithRecovery,
} from '../src/backup/restoreSnapshot';
import { uploadSnapshot } from '../src/backup/uploadSnapshot';

function dataSource(
  bytes: Uint8Array,
  mime = 'application/octet-stream',
): BlobSource {
  return {
    uri: `data:${mime};base64,${bytesToBase64(bytes)}`,
    length: bytes.length,
  };
}

class MemoryTarget implements EmptyVaultTarget {
  readonly files = new Map<string, Uint8Array>();
  readonly discarded: string[] = [];
  activated?: string;
  nonEmpty = false;
  private nextStage = 0;

  async stage(): Promise<string> {
    return `memory://stage-${this.nextStage++}`;
  }

  async isEmpty(): Promise<boolean> {
    return !this.nonEmpty;
  }

  async activate(stagingUri: string): Promise<void> {
    if (this.nonEmpty) throw new Error('Vault target is not empty');
    this.activated = stagingUri;
  }

  async discard(stagingUri: string): Promise<void> {
    this.discarded.push(stagingUri);
    for (const key of this.files.keys()) {
      if (key.startsWith(`${stagingUri}/`)) this.files.delete(key);
    }
  }

  async readFile(uri: string): Promise<Uint8Array> {
    const value = this.files.get(uri);
    if (!value) throw new Error(`Missing staged file ${uri}`);
    return value.slice();
  }

  async writeFile(uri: string, bytes: Uint8Array): Promise<void> {
    this.files.set(uri, bytes.slice());
  }
}

class MemoryBackupStore implements BackupStore {
  readonly objects = new Map<string, Uint8Array>();
  readonly putKeys: string[] = [];
  readonly targetFiles = new Map<string, Uint8Array>();
  failPutAt?: number;
  abortOnGetKey?: string;

  async put(
    key: string,
    source: BlobSource,
    signal: AbortSignal,
  ): Promise<void> {
    signal.throwIfAborted();
    if (this.failPutAt !== undefined && this.putKeys.length === this.failPutAt)
      throw new Error('network');
    this.putKeys.push(key);
    this.objects.set(key, await readDataUri(source.uri));
  }

  async get(
    key: string,
    targetUri: string,
    signal: AbortSignal,
  ): Promise<void> {
    signal.throwIfAborted();
    if (key === this.abortOnGetKey) {
      throw new DOMException('The operation was aborted', 'AbortError');
    }
    const value = this.objects.get(key);
    if (!value) throw new Error('remote object missing');
    this.targetFiles.set(targetUri, value.slice());
  }

  async list(): Promise<{ keys: string[] }> {
    return { keys: [...this.objects.keys()] };
  }

  async remove(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

async function readDataUri(uri: string): Promise<Uint8Array> {
  const match = /^data:[^;]+;base64,(.*)$/.exec(uri);
  if (!match) throw new Error(`Unsupported test source ${uri}`);
  const binary = globalThis.atob(match[1]);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function fixture(): Promise<{
  prepared: PreparedSnapshot;
  store: MemoryBackupStore;
  snapshotKey: string;
  object: ObjectEnvelope;
  manifest: VaultManifest;
  vaultKey: Uint8Array;
}> {
  const setup = await createVault('backup recovery password');
  const plaintext = textToBytes('private image bytes');
  const id = 'object_opaque-1';
  const object = await createObjectEnvelope(plaintext, setup.vaultKey, id);
  const manifest = createManifest();
  manifest.items.push({
    id,
    name: 'private-photo.jpg',
    mimeType: 'image/jpeg',
    size: plaintext.length,
    importedAt: '2026-09-16T00:00:00.000Z',
    digest: digestBytes(plaintext),
  });
  const snapshot: BackupSnapshot = {
    version: 2,
    vaultId: 'vault_opaque-1',
    snapshotId: 'snapshot_opaque-1',
    config: setup.config,
    manifest: await writeManifest(manifest, setup.vaultKey),
  };
  const encodedSnapshot = encodeSnapshot(snapshot);
  const objectBytes = textToBytes(JSON.stringify(object));
  const prepared: PreparedSnapshot = {
    snapshot,
    objects: [{ id, source: dataSource(objectBytes, 'application/json') }],
    encodedSnapshot,
  };
  const store = new MemoryBackupStore();
  const snapshotKey = `vaults/${snapshot.vaultId}/snapshots/${snapshot.snapshotId}.json`;
  return {
    prepared,
    store,
    snapshotKey,
    object,
    manifest,
    vaultKey: setup.vaultKey,
  };
}

test('uploads every object before committing the snapshot and keeps plaintext metadata out of framing', async () => {
  const { prepared, store } = await fixture();

  await uploadSnapshot(store, prepared, new AbortController().signal);

  expect(store.putKeys).toEqual([
    'vaults/vault_opaque-1/objects/object_opaque-1',
    'vaults/vault_opaque-1/snapshots/snapshot_opaque-1.json',
  ]);
  expect(prepared.encodedSnapshot.uri).not.toContain('private-photo.jpg');
  expect(prepared.encodedSnapshot.uri).not.toContain('image/jpeg');
});

test('does not commit a snapshot when an object upload fails', async () => {
  const { prepared, store } = await fixture();
  prepared.objects.push({
    id: 'object_opaque-2',
    source: dataSource(new Uint8Array([2])),
  });
  store.failPutAt = 1;

  await expect(
    uploadSnapshot(store, prepared, new AbortController().signal),
  ).rejects.toThrow('network');
  expect(store.putKeys.some(key => key.includes('/snapshots/'))).toBe(false);
});

test('restores authenticated encrypted content into staging before activation', async () => {
  const { prepared, store, snapshotKey, object } = await fixture();
  await uploadSnapshot(store, prepared, new AbortController().signal);
  const target = new MemoryTarget();
  store.targetFiles.clear();
  store.targetFiles.set = target.files.set.bind(target.files);
  (target as MemoryTarget).files.clear();
  store.targetFiles.set = target.files.set.bind(target.files);

  await restoreSnapshot(
    store,
    snapshotKey,
    'backup recovery password',
    target,
    new AbortController().signal,
  );

  expect(target.activated).toBeTruthy();
  expect(target.discarded).toEqual([]);
  expect(
    await target.readFile(`${target.activated}/objects/${object.id}.vbx`),
  ).toEqual(textToBytes(JSON.stringify(object)));
  expect(await target.readFile(`${target.activated}/manifest.vbx`)).toEqual(
    textToBytes(JSON.stringify(prepared.snapshot.manifest)),
  );
});

test('round-trips an optional recovery envelope and restores with its formatted key', async () => {
  const { prepared, store, snapshotKey, vaultKey } = await fixture();
  const recovery = await createRecovery(vaultKey);
  const snapshot = { ...prepared.snapshot, recovery: recovery.envelope };
  const encodedSnapshot = encodeSnapshot(snapshot);
  const decodedSnapshot = await decodeSnapshot(sourceBytes(encodedSnapshot));
  const formattedRecoveryKey = formatRecoveryKey(recovery.secret);

  expect(decodedSnapshot.recovery).toEqual(recovery.envelope);

  prepared.snapshot = snapshot;
  prepared.encodedSnapshot = encodedSnapshot;
  await uploadSnapshot(store, prepared, new AbortController().signal);
  const target = new MemoryTarget();
  store.targetFiles.set = target.files.set.bind(target.files);
  store.targetFiles.clear();

  await restoreSnapshotWithRecovery(
    store,
    snapshotKey,
    formattedRecoveryKey,
    target,
    new AbortController().signal,
  );

  expect(target.activated).toBeTruthy();
});

test('rejects a wrong recovery key without activating staged data', async () => {
  const { prepared, store, snapshotKey, vaultKey } = await fixture();
  const recovery = await createRecovery(vaultKey);
  prepared.snapshot = { ...prepared.snapshot, recovery: recovery.envelope };
  prepared.encodedSnapshot = encodeSnapshot(prepared.snapshot);
  await uploadSnapshot(store, prepared, new AbortController().signal);
  const target = new MemoryTarget();

  await expect(
    restoreSnapshotWithRecovery(
      store,
      snapshotKey,
      formatRecoveryKey(new Uint8Array(32).fill(1)),
      target,
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(target.activated).toBeUndefined();
  expect(target.discarded).toHaveLength(1);
});

test('keeps legacy snapshots without a recovery envelope compatible', async () => {
  const { prepared, store, snapshotKey } = await fixture();
  const decodedSnapshot = await decodeSnapshot(
    sourceBytes(prepared.encodedSnapshot),
  );

  expect(decodedSnapshot).not.toHaveProperty('recovery');

  await uploadSnapshot(store, prepared, new AbortController().signal);
  const target = new MemoryTarget();
  store.targetFiles.set = target.files.set.bind(target.files);
  await restoreSnapshot(
    store,
    snapshotKey,
    'backup recovery password',
    target,
    new AbortController().signal,
  );

  expect(target.activated).toBeTruthy();
});

test.each([
  [
    'wrong password',
    async (snapshot: BackupSnapshot) => snapshot,
    'wrong password',
  ],
  [
    'malicious KDF parameters',
    async (snapshot: BackupSnapshot) => ({
      ...snapshot,
      config: {
        ...snapshot.config,
        kdf: { ...snapshot.config.kdf, N: 2 ** 20, p: 16 },
      },
    }),
    'backup recovery password',
  ],
])(
  'rejects %s without activation or losing the target',
  async (_label, mutate, password) => {
    const { prepared, store, snapshotKey } = await fixture();
    prepared.snapshot = await mutate(prepared.snapshot);
    prepared.encodedSnapshot = encodeSnapshot(prepared.snapshot);
    await uploadSnapshot(store, prepared, new AbortController().signal);
    const target = new MemoryTarget();

    await expect(
      restoreSnapshot(
        store,
        snapshotKey,
        password,
        target,
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    expect(target.activated).toBeUndefined();
    expect(target.discarded).toHaveLength(1);
  },
);

test('rejects a missing or corrupted object and discards staging', async () => {
  const { prepared, store, snapshotKey } = await fixture();
  await uploadSnapshot(store, prepared, new AbortController().signal);
  store.objects.delete('vaults/vault_opaque-1/objects/object_opaque-1');
  const target = new MemoryTarget();

  await expect(
    restoreSnapshot(
      store,
      snapshotKey,
      'backup recovery password',
      target,
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(target.activated).toBeUndefined();
  expect(target.discarded).toHaveLength(1);
});

test('cancellation and a nonempty target never activate restored data', async () => {
  const { prepared, store, snapshotKey } = await fixture();
  await uploadSnapshot(store, prepared, new AbortController().signal);
  const controller = new AbortController();
  controller.abort();
  const cancelledTarget = new MemoryTarget();

  await expect(
    restoreSnapshot(
      store,
      snapshotKey,
      'backup recovery password',
      cancelledTarget,
      controller.signal,
    ),
  ).rejects.toThrow();
  expect(cancelledTarget.activated).toBeUndefined();

  const nonemptyTarget = new MemoryTarget();
  nonemptyTarget.nonEmpty = true;
  await expect(
    restoreSnapshot(
      store,
      snapshotKey,
      'backup recovery password',
      nonemptyTarget,
      new AbortController().signal,
    ),
  ).rejects.toThrow('Vault target is not empty');
  expect(nonemptyTarget.activated).toBeUndefined();
  expect(nonemptyTarget.discarded).toHaveLength(1);
});
