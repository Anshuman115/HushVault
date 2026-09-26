import {
  digestBytes,
  decryptBytes,
  encryptBytes,
  EncryptedEnvelope,
} from '../crypto/vault';
import { bytesToText, textToBytes } from '../crypto/encoding';

export type VaultItem = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  importedAt: string;
  digest: string;
  revisionId?: string;
  durationMs?: number;
};

export type VaultManifest = {
  version: 1;
  items: VaultItem[];
  /** The order is protected by the encrypted manifest envelope. */
  customOrder?: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isValidDurationMs(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

export function validateDurationMs(value: unknown): asserts value is number {
  if (!isValidDurationMs(value)) {
    throw new Error('Duration metadata was not recognised');
  }
}

export function validateCustomOrder(
  value: unknown,
  itemIds?: readonly string[],
): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error('Custom order was not recognised');
  }

  const order = value as string[];
  const unique = new Set(order);
  if (unique.size !== order.length) {
    throw new Error('Custom order was not recognised');
  }
  if (itemIds) {
    const expected = new Set(itemIds);
    if (unique.size !== expected.size || order.some(id => !expected.has(id))) {
      throw new Error('Custom order was not recognised');
    }
  }
  return order.slice();
}

function validateItem(item: unknown): asserts item is VaultItem {
  if (
    !isRecord(item) ||
    typeof item.id !== 'string' ||
    item.id.length === 0 ||
    typeof item.name !== 'string' ||
    typeof item.mimeType !== 'string' ||
    typeof item.size !== 'number' ||
    !Number.isSafeInteger(item.size) ||
    item.size < 0 ||
    typeof item.importedAt !== 'string' ||
    typeof item.digest !== 'string'
  ) {
    throw new Error('Manifest format was not recognised');
  }
  if (item.revisionId !== undefined) {
    if (typeof item.revisionId !== 'string' || item.revisionId.length === 0) {
      throw new Error('Manifest format was not recognised');
    }
  }
  if (item.durationMs !== undefined && !isValidDurationMs(item.durationMs)) {
    throw new Error('Duration metadata was not recognised');
  }
}

function validateManifest(
  manifest: unknown,
): asserts manifest is VaultManifest {
  if (
    !isRecord(manifest) ||
    manifest.version !== 1 ||
    !Array.isArray(manifest.items)
  ) {
    throw new Error('Manifest format was not recognised');
  }
  manifest.items.forEach(validateItem);
  const itemIds = manifest.items.map(item => item.id);
  if (new Set(itemIds).size !== itemIds.length) {
    throw new Error('Manifest format was not recognised');
  }
  validateCustomOrder(manifest.customOrder, itemIds);
}

export function createManifest(): VaultManifest {
  return { version: 1, items: [] };
}

export async function writeManifest(
  manifest: VaultManifest,
  vaultKey: Uint8Array,
): Promise<EncryptedEnvelope> {
  validateManifest(manifest);
  const plaintext = textToBytes(JSON.stringify(manifest));
  return encryptBytes(plaintext, vaultKey, 'veilbox-manifest');
}

export async function readManifest(
  envelope: EncryptedEnvelope,
  vaultKey: Uint8Array,
): Promise<VaultManifest> {
  const plaintext = await decryptBytes(envelope, vaultKey, 'veilbox-manifest');
  let manifest: unknown;
  try {
    manifest = JSON.parse(bytesToText(plaintext));
  } catch {
    throw new Error('Manifest format was not recognised');
  }
  validateManifest(manifest);
  return manifest;
}

export function hasDigest(manifest: VaultManifest, digest: string): boolean {
  return manifest.items.some(item => item.digest === digest);
}

export { digestBytes };
