import { createVault } from '../src/crypto/vault';
import { LocalDummyStorage } from '../src/storage/LocalDummyStorage';
import { syncItem, syncAllItems } from '../src/storage/sync';
import {
  VaultRepository,
  PrivateFileSystem,
} from '../src/repositories/VaultRepository';
import { textToBytes, bytesToText } from '../src/crypto/encoding';

class MemoryFiles implements PrivateFileSystem {
  readonly files = new Map<string, string>();
  async ensureVault(): Promise<void> {}
  async writeTextAtomic(path: string, content: string): Promise<void> {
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

test('syncs encrypted repository bytes to the injected storage provider', async () => {
  const { vaultKey } = await createVault('sync repository password');
  const repository = new VaultRepository(new MemoryFiles(), vaultKey);
  const item = (
    await repository.importBytes({
      name: 'note.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('private bytes'),
    })
  ).item;
  const provider = new LocalDummyStorage();

  await syncItem(repository, provider, item);

  const remote = await provider.download(item.id);
  expect(bytesToText(remote)).not.toContain('private bytes');
  expect(JSON.parse(bytesToText(remote)).version).toBe(1);
});

test('syncAllItems reports per-item success and failure without stopping', async () => {
  const { vaultKey } = await createVault('sync all password');
  const repository = new VaultRepository(new MemoryFiles(), vaultKey);
  await repository.importBytes({
    name: 'a.jpg',
    mimeType: 'image/jpeg',
    bytes: textToBytes('a'),
  });
  const second = (
    await repository.importBytes({
      name: 'b.jpg',
      mimeType: 'image/jpeg',
      bytes: textToBytes('b'),
    })
  ).item;
  const provider = new LocalDummyStorage();
  await provider.upload(second.id, textToBytes('taken'));

  const summary = await syncAllItems(repository, provider);

  expect(summary.succeeded).toBe(1);
  expect(summary.failed).toBe(1);
  expect(summary.firstError).toBeTruthy();
});
