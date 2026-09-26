import { utf8ToBytes } from '@noble/hashes/utils';
import { fromByteArray, toByteArray } from 'base64-js';

type DecoderConstructor = new () => {
  decode: (bytes: Uint8Array) => string;
};

const TextDecoderImpl: DecoderConstructor | undefined = (
  globalThis as unknown as { TextDecoder?: DecoderConstructor }
).TextDecoder;

/* eslint-disable no-bitwise */
function decodeUtf8(bytes: Uint8Array): string {
  let output = '';
  let index = 0;
  while (index < bytes.length) {
    const byte = bytes[index];
    if (byte < 0x80) {
      output += String.fromCharCode(byte);
      index += 1;
    } else if (byte >= 0xc0 && byte < 0xe0) {
      const codePoint = ((byte & 0x1f) << 6) | (bytes[index + 1] & 0x3f);
      output += String.fromCharCode(codePoint);
      index += 2;
    } else if (byte >= 0xe0 && byte < 0xf0) {
      const codePoint =
        ((byte & 0x0f) << 12) |
        ((bytes[index + 1] & 0x3f) << 6) |
        (bytes[index + 2] & 0x3f);
      output += String.fromCharCode(codePoint);
      index += 3;
    } else {
      const codePoint =
        ((byte & 0x07) << 18) |
        ((bytes[index + 1] & 0x3f) << 12) |
        ((bytes[index + 2] & 0x3f) << 6) |
        (bytes[index + 3] & 0x3f);
      const adjusted = codePoint - 0x10000;
      output += String.fromCharCode(
        0xd800 + (adjusted >> 10),
        0xdc00 + (adjusted & 0x3ff),
      );
      index += 4;
    }
  }
  return output;
}

export function bytesToBase64(bytes: Uint8Array): string {
  return fromByteArray(bytes);
}

export function base64ToBytes(value: string): Uint8Array {
  return toByteArray(value);
}

export function textToBytes(value: string): Uint8Array {
  return utf8ToBytes(value);
}

export function bytesToText(value: Uint8Array): string {
  return TextDecoderImpl
    ? new TextDecoderImpl().decode(value)
    : decodeUtf8(value);
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(
    parts.reduce((size, part) => size + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
