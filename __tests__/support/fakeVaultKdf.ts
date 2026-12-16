import { scryptAsync } from '@noble/hashes/scrypt';
import { base64ToBytes, bytesToBase64 } from '../../src/crypto/encoding';
import type { ScryptParams } from '../../src/platform/vaultKdf';

// Stand-in for the native VaultKdf module, backed by the same scrypt the
// native side must match. Mock the facade with
// jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf')).
export async function scrypt(
  passwordUtf8Base64: string,
  saltBase64: string,
  { N, r, p, dkLen }: ScryptParams,
): Promise<string> {
  const key = await scryptAsync(
    base64ToBytes(passwordUtf8Base64),
    base64ToBytes(saltBase64),
    { N, r, p, dkLen, maxmem: 128 * N * r + 1024 },
  );
  return bytesToBase64(key);
}
