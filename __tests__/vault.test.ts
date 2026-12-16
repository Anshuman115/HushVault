import {
  createVault,
  decryptBytes,
  encryptBytes,
  unlockVault,
} from '../src/crypto/vault';
import {
  createManifest,
  readManifest,
  writeManifest,
} from '../src/repositories/manifestRepository';
import { textToBytes } from '../src/crypto/encoding';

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

describe('encrypted manifest', () => {
  it('recovers the manifest with the vault key', async () => {
    const setup = await createVault('manifest password');
    const manifest = createManifest();
    manifest.items.push({
      id: 'object-1',
      name: 'holiday.jpg',
      mimeType: 'image/jpeg',
      size: 20,
      importedAt: '2026-08-30T00:00:00.000Z',
      digest: 'digest',
    });
    const stored = await writeManifest(manifest, setup.vaultKey);

    await expect(readManifest(stored, setup.vaultKey)).resolves.toEqual(
      manifest,
    );
  });
});
