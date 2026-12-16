import { utf8ToBytes } from '@noble/hashes/utils';
import { fromByteArray, toByteArray } from 'base64-js';

export function bytesToBase64(bytes: Uint8Array): string {
  return fromByteArray(bytes);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return fromByteArray(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/[=]+$/, '');
}

export function base64ToBytes(value: string): Uint8Array {
  return toByteArray(value);
}

export function textToBytes(value: string): Uint8Array {
  return utf8ToBytes(value);
}
