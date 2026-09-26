import { secureRandomBytes } from './random';
import { bytesToBase64, base64ToBytes } from './encoding';
import {
  decryptBytes,
  digestBytes,
  encryptBytes,
  type EncryptedEnvelope,
} from './vault';

export type RecoveryEnvelope = {
  version: 1;
  keyId: string;
  wrappedVaultKey: EncryptedEnvelope;
};

function base64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function group(value: string): string {
  return value.match(/.{1,4}/g)?.join('-') ?? value;
}

export function formatRecoveryKey(secret: Uint8Array): string {
  if (secret.length !== 32) throw new Error('Invalid recovery key');
  const payload = base64Url(secret);
  const checksum = base64Url(new Uint8Array(digestBytesBytes(secret))).slice(
    0,
    8,
  );
  return `${group(payload)}-${group(checksum)}`;
}

function digestBytesBytes(secret: Uint8Array): Uint8Array {
  const encoded = digestBytes(secret);
  return base64ToBytes(encoded);
}

function fromBase64Url(value: string): Uint8Array {
  const standard = value.replaceAll('-', '+').replaceAll('_', '/');
  const padding = '='.repeat((4 - (standard.length % 4)) % 4);
  return base64ToBytes(standard + padding);
}

export function parseRecoveryKey(value: string): Uint8Array {
  const normalized = value.replace(/\s/g, '');
  let compact: string;
  if (normalized.length === 63) {
    const payloadGrouped = normalized.slice(0, 53);
    const checksumGrouped = normalized.slice(54);
    if (
      normalized[53] !== '-' ||
      !isGrouped(payloadGrouped, 43) ||
      !isGrouped(checksumGrouped, 8)
    )
      throw new Error('Invalid recovery key');
    compact = ungroup(payloadGrouped, 43) + ungroup(checksumGrouped, 8);
  } else {
    compact = normalized.replace(/-/g, '');
  }
  if (!/^[A-Za-z0-9_-]{51}$/.test(compact))
    throw new Error('Invalid recovery key');
  const payload = compact.slice(0, 43);
  const checksum = compact.slice(43);
  let secret: Uint8Array;
  try {
    secret = fromBase64Url(payload);
  } catch {
    throw new Error('Invalid recovery key');
  }
  if (
    secret.length !== 32 ||
    base64Url(digestBytesBytes(secret)).slice(0, 8) !== checksum
  )
    throw new Error('Invalid recovery key');
  return secret;
}

function isGrouped(value: string, ungroupedLength: number): boolean {
  if (value.length !== ungroupedLength + Math.ceil(ungroupedLength / 4) - 1)
    return false;
  let offset = 0;
  for (let start = 0; start < ungroupedLength; start += 4) {
    offset += Math.min(4, ungroupedLength - start);
    if (offset < value.length) {
      if (value[offset] !== '-') return false;
      offset += 1;
    }
  }
  return true;
}

function ungroup(value: string, ungroupedLength: number): string {
  let result = '';
  let offset = 0;
  for (let start = 0; start < ungroupedLength; start += 4) {
    const size = Math.min(4, ungroupedLength - start);
    result += value.slice(offset, offset + size);
    offset += size;
    if (offset < value.length) offset += 1;
  }
  if (result.length !== ungroupedLength)
    throw new Error('Invalid recovery key');
  return result;
}

export async function createRecovery(vaultKey: Uint8Array): Promise<{
  secret: Uint8Array;
  envelope: RecoveryEnvelope;
}> {
  if (vaultKey.length !== 32) throw new Error('Invalid vault key');
  const secret = secureRandomBytes(32);
  return {
    secret,
    envelope: {
      version: 1,
      keyId: digestBytes(secret),
      wrappedVaultKey: await encryptBytes(
        vaultKey,
        secret,
        'hushvault-recovery-v1',
      ),
    },
  };
}

export async function unlockRecovery(
  secret: Uint8Array,
  envelope: RecoveryEnvelope,
): Promise<Uint8Array> {
  if (
    secret.length !== 32 ||
    envelope.version !== 1 ||
    envelope.keyId !== digestBytes(secret)
  )
    throw new Error('Invalid recovery key');
  return decryptBytes(
    envelope.wrappedVaultKey,
    secret,
    'hushvault-recovery-v1',
  );
}
