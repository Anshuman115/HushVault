import {
  createVault,
  decryptBytes,
  encryptBytes,
  unlockVault,
} from '../src/crypto/vault';
import { textToBytes } from '../src/crypto/encoding';

jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf'));

const bytes = textToBytes('a private photograph');

describe('vault encryption', () => {
  it('round trips media and does not keep plaintext in the envelope', async () => {
    const setup = await createVault('correct horse battery staple');
    const encrypted = await encryptBytes(bytes, setup.vaultKey, 'object-1');

    expect(encrypted.ciphertext).not.toContain('private photograph');
    await expect(
      decryptBytes(encrypted, setup.vaultKey, 'object-1'),
    ).resolves.toEqual(bytes);
  });

  it('rejects a wrong password', async () => {
    const setup = await createVault('right password');

    await expect(unlockVault('wrong password', setup.config)).rejects.toThrow(
      'Vault password was not accepted',
    );
  });

  it('rejects tampered ciphertext', async () => {
    const setup = await createVault('right password');
    const encrypted = await encryptBytes(bytes, setup.vaultKey, 'object-1');
    encrypted.ciphertext = `${encrypted.ciphertext.slice(0, -2)}aa`;

    await expect(
      decryptBytes(encrypted, setup.vaultKey, 'object-1'),
    ).rejects.toThrow('Ciphertext could not be verified');
  });

  it('rejects malformed KDF parameters before expensive work', async () => {
    const setup = await createVault('valid parameter password');
    const malformed = {
      ...setup.config,
      kdf: { ...setup.config.kdf, N: 2 ** 30 },
    };

    await expect(
      unlockVault('valid parameter password', malformed),
    ).rejects.toThrow('Vault password was not accepted');
  });
});

describe('vault identity', () => {
  it('gives each vault a random URL-safe id that stays in the stored config', async () => {
    const first = await createVault('right password');
    const second = await createVault('right password');

    expect(first.config.vaultId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(second.config.vaultId).not.toBe(first.config.vaultId);
    expect(JSON.parse(JSON.stringify(first.config)).vaultId).toBe(
      first.config.vaultId,
    );
  });
});
