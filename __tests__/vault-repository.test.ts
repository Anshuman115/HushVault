import {
  VaultRepository,
  PrivateFileSystem,
} from '../src/repositories/VaultRepository';
import { createVault } from '../src/crypto/vault';
import { textToBytes } from '../src/crypto/encoding';

class MemoryFiles implements PrivateFileSystem {
  readonly files = new Map<string, string>();
  failNextWrite = false;
  async ensureVault(): Promise<void> {}
  async writeTextAtomic(path: string, content: string): Promise<void> {
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error('simulated interrupted write');
    }
    this.files.set(path, content);
  }
  async readText(path: string): Promise<string> {
    const value = this.files.get(path);
    if (value === undefined) throw new Error('File was not found');
    return value;
  }
  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }
  async delete(path: string): Promise<void> {
    this.files.delete(path);
  }
}

describe('VaultRepository', () => {
  it('imports once, detects duplicates, recovers bytes, and removes an item', async () => {
    const { vaultKey } = await createVault('repository password');
    const files = new MemoryFiles();
    const repository = new VaultRepository(files, vaultKey);
    const source = textToBytes('same media');

    const first = await repository.importBytes({
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      bytes: source,
    });
    const duplicate = await repository.importBytes({
      name: 'renamed.jpg',
      mimeType: 'image/jpeg',
      bytes: source,
    });

    expect(first.duplicate).toBe(false);
    expect(duplicate).toEqual({ duplicate: true, item: first.item });
    await expect(repository.readBytes(first.item.id)).resolves.toEqual(source);
    await repository.deleteItem(first.item.id);
    await expect(repository.readBytes(first.item.id)).rejects.toThrow(
      'Vault item was not found',
    );
  });

  it('fails closed when an encrypted object is corrupted', async () => {
    const { vaultKey } = await createVault('corrupt object password');
    const files = new MemoryFiles();
    const repository = new VaultRepository(files, vaultKey);
    const result = await repository.importBytes({
      name: 'photo.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('protected media'),
    });
    const objectPath = [...files.files.keys()].find(path =>
      path.startsWith('objects/'),
    )!;
    const stored = files.files.get(objectPath)!;
    files.files.set(objectPath, `${stored.slice(0, -1)} `);

    await expect(repository.readBytes(result.item.id)).rejects.toThrow(
      'Vault item could not be verified',
    );
  });

  it('leaves the manifest unchanged when an object write is interrupted', async () => {
    const { vaultKey } = await createVault('interrupted write password');
    const files = new MemoryFiles();
    const repository = new VaultRepository(files, vaultKey);
    await repository.initialise();
    files.failNextWrite = true;

    await expect(
      repository.importBytes({
        name: 'photo.jpg',
        mimeType: 'image/jpeg',
        bytes: textToBytes('interrupted media'),
      }),
    ).rejects.toThrow('simulated interrupted write');
    await expect(repository.listItems()).resolves.toEqual([]);
  });
});
