import { createVault } from '../src/crypto/vault';
import {
  createManifest,
  readManifest,
  writeManifest,
} from '../src/repositories/manifestRepository';
import {
  PrivateFileSystem,
  VaultRepository,
} from '../src/repositories/VaultRepository';
import { textToBytes } from '../src/crypto/encoding';

class MemoryFiles implements PrivateFileSystem {
  readonly files = new Map<string, string>();

  async ensureVault(): Promise<void> {}

  async writeTextAtomic(path: string, content: string): Promise<void> {
    this.files.set(path, content);
  }

  async readText(path: string): Promise<string> {
    const content = this.files.get(path);
    if (content === undefined) throw new Error('File was not found');
    return content;
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }

  async delete(path: string): Promise<void> {
    this.files.delete(path);
  }
}

describe('vault repository metadata', () => {
  it('reads a version 1 manifest that has no newer metadata fields', async () => {
    const { vaultKey } = await createVault('legacy metadata password');
    const legacy = createManifest();
    legacy.items.push({
      id: 'legacy-item',
      name: 'legacy.jpg',
      mimeType: 'image/jpeg',
      size: 3,
      importedAt: '2026-09-01T00:00:00.000Z',
      digest: 'legacy-digest',
    });
    const envelope = await writeManifest(legacy, vaultKey);
    const files = new MemoryFiles();
    await files.writeTextAtomic('manifest.vbx', JSON.stringify(envelope));

    const repository = new VaultRepository(files, vaultKey);
    await repository.initialise();

    await expect(repository.listItems()).resolves.toEqual(legacy.items);
    await expect(readManifest(envelope, vaultKey)).resolves.toEqual(legacy);
  });

  it('assigns an opaque revision id and preserves it for duplicate imports', async () => {
    const { vaultKey } = await createVault('revision metadata password');
    const repository = new VaultRepository(new MemoryFiles(), vaultKey);
    const bytes = textToBytes('revision bytes');

    const first = await repository.importBytes({
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      bytes,
    });
    const duplicate = await repository.importBytes({
      name: 'renamed.jpg',
      mimeType: 'image/jpeg',
      bytes,
    });

    expect(first.item.revisionId).toEqual(expect.any(String));
    expect(first.item.revisionId).not.toBe(first.item.id);
    expect(duplicate).toEqual({ duplicate: true, item: first.item });
  });

  it('accepts a non-negative safe integer duration in milliseconds', async () => {
    const { vaultKey } = await createVault('duration metadata password');
    const repository = new VaultRepository(new MemoryFiles(), vaultKey);

    const result = await repository.importBytes({
      name: 'clip.mp4',
      mimeType: 'video/mp4',
      bytes: textToBytes('video bytes'),
      durationMs: 12_345,
    });

    expect(result.item.durationMs).toBe(12_345);
  });

  it.each([
    ['negative', -1],
    ['fractional', 1.5],
    ['infinite', Infinity],
    ['not a number', NaN],
    ['unsafe integer', Number.MAX_SAFE_INTEGER + 1],
    ['wrong runtime type', '123'],
    ['null', null],
  ])('rejects malformed duration metadata: %s', async (_label, durationMs) => {
    const { vaultKey } = await createVault(`invalid duration ${_label}`);
    const repository = new VaultRepository(new MemoryFiles(), vaultKey);

    await expect(
      repository.importBytes({
        name: 'clip.mp4',
        mimeType: 'video/mp4',
        bytes: textToBytes('video bytes'),
        durationMs: durationMs as unknown as number,
      }),
    ).rejects.toThrow('Duration metadata was not recognised');
  });

  it('persists custom order inside the encrypted manifest and reorders only visible slots', async () => {
    const { vaultKey } = await createVault('custom order metadata password');
    const files = new MemoryFiles();
    const repository = new VaultRepository(files, vaultKey);
    const imports = [];
    for (const name of ['one.jpg', 'two.jpg', 'three.jpg']) {
      imports.push(
        await repository.importBytes({
          name,
          mimeType: 'image/jpeg',
          bytes: textToBytes(name),
        }),
      );
    }
    const ids = imports.map(result => result.item.id);

    await repository.setCustomOrder([ids[2], ids[0], ids[1]]);
    await expect(repository.getCustomOrder()).resolves.toEqual([
      ids[2],
      ids[0],
      ids[1],
    ]);

    await repository.reorderVisible([ids[1], ids[2]]);
    await expect(repository.getCustomOrder()).resolves.toEqual([
      ids[1],
      ids[0],
      ids[2],
    ]);

    const reloaded = new VaultRepository(files, vaultKey);
    await expect(reloaded.getCustomOrder()).resolves.toEqual([
      ids[1],
      ids[0],
      ids[2],
    ]);

    const storedEnvelope = JSON.parse(files.files.get('manifest.vbx')!);
    expect(storedEnvelope.ciphertext).not.toContain(ids[1]);
  });

  it('keeps custom order valid when a new item is imported', async () => {
    const { vaultKey } = await createVault('custom order append password');
    const repository = new VaultRepository(new MemoryFiles(), vaultKey);
    const first = await repository.importBytes({
      name: 'one.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('one'),
    });
    await repository.setCustomOrder([first.item.id]);

    const second = await repository.importBytes({
      name: 'two.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('two'),
    });

    await expect(repository.getCustomOrder()).resolves.toEqual([
      first.item.id,
      second.item.id,
    ]);
  });

  it('rejects malformed or incomplete custom orders before persistence', async () => {
    const { vaultKey } = await createVault('invalid custom order password');
    const repository = new VaultRepository(new MemoryFiles(), vaultKey);
    const first = await repository.importBytes({
      name: 'one.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('one'),
    });
    const second = await repository.importBytes({
      name: 'two.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('two'),
    });

    await expect(
      repository.setCustomOrder([first.item.id, first.item.id]),
    ).rejects.toThrow('Custom order was not recognised');
    await expect(
      repository.setCustomOrder([first.item.id, 'unknown-item']),
    ).rejects.toThrow('Custom order was not recognised');
    await expect(
      repository.reorderVisible([second.item.id, second.item.id]),
    ).rejects.toThrow('Custom order was not recognised');
  });
});
