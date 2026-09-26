import type { BackupStore } from '../providers/contracts';
import { bytesToText, textToBytes } from '../crypto/encoding';
import { parseRecoveryKey, unlockRecovery } from '../crypto/recovery';
import { decryptObject, digestBytes, unlockVault } from '../crypto/vault';
import { readManifest } from '../repositories/manifestRepository';
import { decodeSnapshot, isSafeObjectId, type BackupSnapshot } from './format';

export interface EmptyVaultTarget {
  stage(): Promise<string>;
  isEmpty?(): Promise<boolean>;
  activate(stagingUri: string): Promise<void>;
  discard(stagingUri: string): Promise<void>;
  readFile?(uri: string): Promise<Uint8Array>;
  writeFile?(uri: string, bytes: Uint8Array): Promise<void>;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted)
    throw new DOMException('The operation was aborted', 'AbortError');
}

async function readStaged(
  target: EmptyVaultTarget,
  uri: string,
): Promise<Uint8Array> {
  if (!target.readFile)
    throw new Error('Restore target cannot read staged files');
  return target.readFile(uri);
}

async function writeStaged(
  target: EmptyVaultTarget,
  uri: string,
  bytes: Uint8Array,
): Promise<void> {
  if (!target.writeFile)
    throw new Error('Restore target cannot write staged files');
  await target.writeFile(uri, bytes);
}

async function restoreSnapshotWithVaultKey(
  store: BackupStore,
  snapshotKey: string,
  target: EmptyVaultTarget,
  signal: AbortSignal,
  unlock: (snapshot: BackupSnapshot) => Promise<Uint8Array>,
): Promise<void> {
  const staging = await target.stage();
  try {
    throwIfAborted(signal);
    if (target.isEmpty && !(await target.isEmpty()))
      throw new Error('Vault target is not empty');
    const snapshotUri = `${staging}/snapshot.json`;
    await store.get(snapshotKey, snapshotUri, signal);
    const snapshot = await decodeSnapshot(
      await readStaged(target, snapshotUri),
    );
    const vaultKey = await unlock(snapshot);
    const manifest = await readManifest(snapshot.manifest, vaultKey);
    const base = `vaults/${snapshot.vaultId}`;
    for (const item of manifest.items) {
      throwIfAborted(signal);
      if (!isSafeObjectId(item.id)) throw new Error('corrupt');
      const uri = `${staging}/objects/${item.id}.vbx`;
      await store.get(`${base}/objects/${item.id}`, uri, signal);
      const objectBytes = await readStaged(target, uri);
      const object = JSON.parse(bytesToText(objectBytes));
      const plaintext = await decryptObject(object, vaultKey, item.id);
      if (digestBytes(plaintext) !== item.digest) throw new Error('corrupt');
    }
    throwIfAborted(signal);
    await writeStaged(
      target,
      `${staging}/manifest.vbx`,
      textToBytes(JSON.stringify(snapshot.manifest)),
    );
    await target.activate(staging);
  } catch (error) {
    await target.discard(staging).catch(() => undefined);
    throw error;
  }
}

export async function restoreSnapshot(
  store: BackupStore,
  snapshotKey: string,
  password: string,
  target: EmptyVaultTarget,
  signal: AbortSignal,
): Promise<void> {
  return restoreSnapshotWithVaultKey(
    store,
    snapshotKey,
    target,
    signal,
    snapshot => unlockVault(password, snapshot.config),
  );
}

export async function restoreSnapshotWithRecovery(
  store: BackupStore,
  snapshotKey: string,
  recoveryKey: string,
  target: EmptyVaultTarget,
  signal: AbortSignal,
): Promise<void> {
  return restoreSnapshotWithVaultKey(
    store,
    snapshotKey,
    target,
    signal,
    async snapshot => {
      if (!snapshot.recovery)
        throw new Error('Snapshot has no recovery envelope');
      return unlockRecovery(parseRecoveryKey(recoveryKey), snapshot.recovery);
    },
  );
}
