import type { BlobSource } from '../providers/contracts';
import type { RecoveryEnvelope } from '../crypto/recovery';
import type { EncryptedEnvelope, VaultConfig } from '../crypto/vault';
import {
  bytesToBase64,
  base64ToBytes,
  bytesToText,
  textToBytes,
} from '../crypto/encoding';

export type BackupSnapshot = {
  version: 2;
  vaultId: string;
  snapshotId: string;
  config: VaultConfig;
  manifest: EncryptedEnvelope;
  recovery?: RecoveryEnvelope;
};

export type PreparedSnapshot = {
  snapshot: BackupSnapshot;
  objects: { id: string; source: BlobSource }[];
  encodedSnapshot: BlobSource;
};

const idPattern = /^[A-Za-z0-9_-]{1,128}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!isRecord(value)) return false;
  return (
    value.version === 1 &&
    value.algorithm === 'AES-256-GCM' &&
    typeof value.nonce === 'string' &&
    typeof value.ciphertext === 'string' &&
    typeof value.associatedData === 'string'
  );
}

function isRecoveryEnvelope(value: unknown): value is RecoveryEnvelope {
  if (!isRecord(value)) return false;
  return (
    value.version === 1 &&
    typeof value.keyId === 'string' &&
    isEncryptedEnvelope(value.wrappedVaultKey)
  );
}

export function validateSnapshot(snapshot: BackupSnapshot): void {
  if (
    snapshot.version !== 2 ||
    !idPattern.test(snapshot.vaultId) ||
    !idPattern.test(snapshot.snapshotId) ||
    !snapshot.config ||
    !snapshot.manifest ||
    (snapshot.recovery !== undefined && !isRecoveryEnvelope(snapshot.recovery))
  )
    throw new Error('corrupt');
}

export function encodeSnapshot(snapshot: BackupSnapshot): BlobSource {
  validateSnapshot(snapshot);
  const bytes = textToBytes(JSON.stringify(snapshot));
  return {
    uri: `data:application/json;base64,${bytesToBase64(bytes)}`,
    length: bytes.length,
  };
}

export async function decodeSnapshot(
  source: Uint8Array,
): Promise<BackupSnapshot> {
  let snapshot: BackupSnapshot;
  try {
    snapshot = JSON.parse(bytesToText(source)) as BackupSnapshot;
    validateSnapshot(snapshot);
  } catch {
    throw new Error('corrupt');
  }
  return snapshot;
}

export function sourceBytes(source: BlobSource): Uint8Array {
  const match = /^data:[^;]+;base64,(.*)$/.exec(source.uri);
  if (!match) throw new Error('configuration');
  return base64ToBytes(match[1]);
}

export function isSafeObjectId(id: string): boolean {
  return idPattern.test(id);
}
