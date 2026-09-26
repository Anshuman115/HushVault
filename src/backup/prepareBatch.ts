import type { CiphertextReference, PreparedBatch } from './contracts';

export type PrepareBatchInput = {
  id: string;
  connectionId: string;
  generation: number;
  blobs: ReadonlyArray<CiphertextReference>;
  snapshot: CiphertextReference;
};

const opaqueIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const keySegmentPattern = /^[A-Za-z0-9_-]{1,128}$/;
const digestPattern = /^[A-Za-z0-9+/=_-]{1,512}$/;

function opaqueId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !opaqueIdPattern.test(value)) {
    throw new Error(`Invalid opaque ${label}`);
  }
  return value;
}

function objectKey(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > 256 ||
    value.split('/').some(segment => !keySegmentPattern.test(segment))
  ) {
    throw new Error('Invalid ciphertext key');
  }
  return value;
}

function ciphertextReference(value: CiphertextReference): CiphertextReference {
  if (!value || typeof value !== 'object')
    throw new Error('Invalid ciphertext reference');
  if (typeof value.uri !== 'string' || value.uri.length === 0) {
    throw new Error('Invalid ciphertext URI');
  }
  if (!Number.isInteger(value.length) || value.length < 0) {
    throw new Error('Invalid ciphertext length');
  }
  if (
    typeof value.ciphertextDigest !== 'string' ||
    !digestPattern.test(value.ciphertextDigest)
  ) {
    throw new Error('Invalid ciphertext digest');
  }

  return {
    key: objectKey(value.key),
    uri: value.uri,
    length: value.length,
    ciphertextDigest: value.ciphertextDigest,
  };
}

export function prepareBatch(input: PrepareBatchInput): PreparedBatch {
  if (!Number.isInteger(input.generation) || input.generation < 0) {
    throw new Error('Invalid backup generation');
  }
  if (!Array.isArray(input.blobs)) throw new Error('Invalid ciphertext blobs');

  return {
    id: opaqueId(input.id, 'batch ID'),
    connectionId: opaqueId(input.connectionId, 'connection ID'),
    generation: input.generation,
    blobs: input.blobs.map(ciphertextReference),
    snapshot: ciphertextReference(input.snapshot),
  };
}
