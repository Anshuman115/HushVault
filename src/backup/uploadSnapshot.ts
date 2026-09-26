import type { BackupStore } from '../providers/contracts';
import { validateSnapshot, type PreparedSnapshot } from './format';

export async function uploadSnapshot(
  store: BackupStore,
  prepared: PreparedSnapshot,
  signal: AbortSignal,
): Promise<void> {
  validateSnapshot(prepared.snapshot);
  const ids = new Set<string>();
  for (const object of prepared.objects) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(object.id) || ids.has(object.id))
      throw new Error('corrupt');
    ids.add(object.id);
  }
  const base = `vaults/${prepared.snapshot.vaultId}`;
  for (const object of prepared.objects) {
    signal.throwIfAborted();
    await store.put(`${base}/objects/${object.id}`, object.source, signal);
  }
  signal.throwIfAborted();
  await store.put(
    `${base}/snapshots/${prepared.snapshot.snapshotId}.json`,
    prepared.encodedSnapshot,
    signal,
  );
}
