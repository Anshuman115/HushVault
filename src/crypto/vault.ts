import { gcm } from '@noble/ciphers/aes';
import { scryptAsync } from '@noble/hashes/scrypt';
import { sha256 } from '@noble/hashes/sha2';
import { base64ToBytes, bytesToBase64 } from './encoding';
import { textToBytes } from './encoding';
import { secureRandomBytes } from './random';

export type EncryptedEnvelope = {
  version: 1;
  algorithm: 'AES-256-GCM';
  nonce: string;
  ciphertext: string;
  associatedData: string;
};

export type VaultConfig = {
  version: 1;
  kdf: {
    name: 'scrypt';
    salt: string;
    N: number;
    r: number;
    p: number;
    dkLen: 32;
  };
  wrappedVaultKey: EncryptedEnvelope;
};

export type VaultSetup = {
  config: VaultConfig;
  vaultKey: Uint8Array;
};

export type ObjectEnvelope = {
  version: 1;
  id: string;
  wrappedKey: EncryptedEnvelope;
  content: EncryptedEnvelope;
};

const KDF_OPTIONS = {
  N: 16_384,
  r: 8,
  p: 1,
  dkLen: 32 as const,
  maxmem: 128 * 16_384 * 8 + 1024,
};

function validateKdfConfig(config: VaultConfig): void {
  const { kdf } = config;
  const validN =
    Number.isInteger(kdf.N) &&
    kdf.N >= 1_024 &&
    kdf.N <= 1_048_576 &&
    Number.isInteger(Math.log2(kdf.N));
  if (
    config.version !== 1 ||
    kdf.name !== 'scrypt' ||
    !validN ||
    !Number.isInteger(kdf.r) ||
    kdf.r < 1 ||
    kdf.r > 32 ||
    !Number.isInteger(kdf.p) ||
    kdf.p < 1 ||
    kdf.p > 16 ||
    kdf.dkLen !== 32 ||
    base64ToBytes(kdf.salt).length !== 16
  ) {
    throw new Error('Vault settings were not recognised');
  }
}

async function deriveWrappingKey(
  password: string,
  salt: Uint8Array,
): Promise<Uint8Array> {
  return scryptAsync(password, salt, KDF_OPTIONS);
}

export async function createVault(password: string): Promise<VaultSetup> {
  if (password.length < 10) {
    throw new Error('Choose a password with at least 10 characters');
  }
  const salt = secureRandomBytes(16);
  const vaultKey = secureRandomBytes(32);
  const config = await createVaultConfigForKey(password, vaultKey, salt);
  return { config, vaultKey };
}

export async function createVaultConfigForKey(
  password: string,
  vaultKey: Uint8Array,
  salt = secureRandomBytes(16),
): Promise<VaultConfig> {
  if (password.length < 10) {
    throw new Error('Choose a password with at least 10 characters');
  }
  if (vaultKey.length !== 32 || salt.length !== 16)
    throw new Error('Invalid vault key material');
  const wrappingKey = await deriveWrappingKey(password, salt);
  const wrappedVaultKey = await encryptBytes(
    vaultKey,
    wrappingKey,
    'hushvault-vault-key',
  );
  return {
    version: 1,
    kdf: { name: 'scrypt', salt: bytesToBase64(salt), ...KDF_OPTIONS },
    wrappedVaultKey,
  };
}

export async function unlockVault(
  password: string,
  config: VaultConfig,
): Promise<Uint8Array> {
  try {
    validateKdfConfig(config);
    const salt = base64ToBytes(config.kdf.salt);
    const wrappingKey = await scryptAsync(password, salt, {
      N: config.kdf.N,
      r: config.kdf.r,
      p: config.kdf.p,
      dkLen: config.kdf.dkLen,
      maxmem: 128 * config.kdf.N * config.kdf.r + 1024,
    });
    return await decryptBytes(
      config.wrappedVaultKey,
      wrappingKey,
      'hushvault-vault-key',
    );
  } catch {
    throw new Error('Vault password was not accepted');
  }
}

export async function encryptBytes(
  plaintext: Uint8Array,
  key: Uint8Array,
  associatedData: string,
): Promise<EncryptedEnvelope> {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM requires a 32-byte key');
  }
  const nonce = secureRandomBytes(12);
  const aad = textToBytes(associatedData);
  const ciphertext = gcm(key, nonce, aad).encrypt(plaintext);
  return {
    version: 1,
    algorithm: 'AES-256-GCM',
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
    associatedData: bytesToBase64(aad),
  };
}

export async function decryptBytes(
  envelope: EncryptedEnvelope,
  key: Uint8Array,
  associatedData: string,
): Promise<Uint8Array> {
  try {
    if (envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM') {
      throw new Error('Unsupported encryption envelope');
    }
    const expectedAad = textToBytes(associatedData);
    if (bytesToBase64(expectedAad) !== envelope.associatedData) {
      throw new Error('Associated data mismatch');
    }
    return gcm(key, base64ToBytes(envelope.nonce), expectedAad).decrypt(
      base64ToBytes(envelope.ciphertext),
    );
  } catch {
    throw new Error('Ciphertext could not be verified');
  }
}

export async function createObjectEnvelope(
  plaintext: Uint8Array,
  vaultKey: Uint8Array,
  id: string,
): Promise<ObjectEnvelope> {
  const objectKey = secureRandomBytes(32);
  return {
    version: 1,
    id,
    wrappedKey: await encryptBytes(
      objectKey,
      vaultKey,
      `hushvault-object-key:${id}`,
    ),
    content: await encryptBytes(plaintext, objectKey, `hushvault-object:${id}`),
  };
}

export async function decryptObject(
  envelope: ObjectEnvelope,
  vaultKey: Uint8Array,
  id: string,
): Promise<Uint8Array> {
  if (envelope.version !== 1 || envelope.id !== id) {
    throw new Error('Object envelope was not recognised');
  }
  const objectKey = await decryptBytes(
    envelope.wrappedKey,
    vaultKey,
    `hushvault-object-key:${id}`,
  );
  return decryptBytes(envelope.content, objectKey, `hushvault-object:${id}`);
}

export function digestBytes(bytes: Uint8Array): string {
  return bytesToBase64(sha256(bytes));
}
