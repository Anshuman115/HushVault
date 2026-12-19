import { gcm } from '@noble/ciphers/aes';
import { sha256 } from '@noble/hashes/sha2';
import { base64ToBytes, bytesToBase64, bytesToBase64Url } from './encoding';
import { textToBytes } from './encoding';
import { scrypt, ScryptParams } from '../platform/vaultKdf';
import { secureRandomBytes } from './random';

export type EncryptedEnvelope = {
  version: 1;
  algorithm: 'AES-256-GCM';
  nonce: string;
  ciphertext: string;
  associatedData: string;
};

export type RecoveryEnvelope = {
  version: 1;
  keyId: string;
  wrappedVaultKey: EncryptedEnvelope;
};

/** Stored on the phone and uploaded as `vault.json`, so it carries both wrappings of the vault key. */
export type VaultConfig = {
  version: 1;
  vaultId: string;
  kdf: {
    name: 'scrypt';
    salt: string;
    N: number;
    r: number;
    p: number;
    dkLen: 32;
  };
  wrappedVaultKey: EncryptedEnvelope;
  recovery: RecoveryEnvelope;
};

export type VaultSetup = {
  config: VaultConfig;
  vaultKey: Uint8Array;
  recoverySecret: Uint8Array;
};

const KDF_OPTIONS = {
  N: 65_536,
  r: 8,
  p: 1,
  dkLen: 32 as const,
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
  params: ScryptParams,
): Promise<Uint8Array> {
  return base64ToBytes(
    await scrypt(
      bytesToBase64(textToBytes(password)),
      bytesToBase64(salt),
      params,
    ),
  );
}

export async function createVault(password: string): Promise<VaultSetup> {
  if (password.length < 10) {
    throw new Error('Choose a password with at least 10 characters');
  }
  const salt = secureRandomBytes(16);
  const vaultKey = secureRandomBytes(32);
  const vaultId = bytesToBase64Url(secureRandomBytes(16));
  const recovery = await createRecovery(vaultKey);
  const config = await createVaultConfigForKey(
    password,
    vaultKey,
    vaultId,
    recovery.envelope,
    salt,
  );
  return { config, vaultKey, recoverySecret: recovery.secret };
}

export async function createVaultConfigForKey(
  password: string,
  vaultKey: Uint8Array,
  vaultId: string,
  recovery: RecoveryEnvelope,
  salt = secureRandomBytes(16),
): Promise<VaultConfig> {
  if (password.length < 10) {
    throw new Error('Choose a password with at least 10 characters');
  }
  if (vaultKey.length !== 32 || salt.length !== 16)
    throw new Error('Invalid vault key material');
  const wrappingKey = await deriveWrappingKey(password, salt, KDF_OPTIONS);
  const wrappedVaultKey = await encryptBytes(
    vaultKey,
    wrappingKey,
    'hushvault-vault-key',
  );
  return {
    version: 1,
    vaultId,
    kdf: { name: 'scrypt', salt: bytesToBase64(salt), ...KDF_OPTIONS },
    wrappedVaultKey,
    recovery,
  };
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

export const PASSWORD_NOT_ACCEPTED = 'Vault password was not accepted';

export async function unlockVault(
  password: string,
  config: VaultConfig,
): Promise<Uint8Array> {
  try {
    validateKdfConfig(config);
    const salt = base64ToBytes(config.kdf.salt);
    const wrappingKey = await deriveWrappingKey(password, salt, config.kdf);
    return await decryptBytes(
      config.wrappedVaultKey,
      wrappingKey,
      'hushvault-vault-key',
    );
  } catch {
    throw new Error(PASSWORD_NOT_ACCEPTED);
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

export function digestBytes(bytes: Uint8Array): string {
  return bytesToBase64(sha256(bytes));
}
