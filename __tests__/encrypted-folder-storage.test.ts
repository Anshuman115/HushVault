import {
  EncryptedFolderStorage,
  FolderStorageFileSystem,
} from '../src/storage/EncryptedFolderStorage';

function createFakeFileSystem(): FolderStorageFileSystem & {
  writes: Array<[string, Uint8Array | string]>;
  files: Map<string, Uint8Array | string>;
} {
  const files = new Map<string, Uint8Array | string>();
  const writes: Array<[string, Uint8Array | string]> = [];
  return {
    files,
    writes,
    async writeBytes(path, bytes) {
      const copy = bytes.slice();
      files.set(path, copy);
      writes.push([path, copy]);
    },
    async writeText(path, text) {
      files.set(path, text);
      writes.push([path, text]);
    },
    async readBytes(path) {
      const value = files.get(path);
      if (!(value instanceof Uint8Array))
        throw new Error('Bytes were not found');
      return value.slice();
    },
    async readText(path) {
      const value = files.get(path);
      if (typeof value !== 'string') throw new Error('Text was not found');
      return value;
    },
    async list(directory) {
      return [...files.keys()]
        .filter(path => path.startsWith(`${directory}/`))
        .map(path => path.slice(directory.length + 1));
    },
    async remove(path) {
      files.delete(path);
    },
  };
}

test('encrypted folder storage writes ciphertext and metadata sidecars without plaintext names', async () => {
  const fileSystem = createFakeFileSystem();
  const storage = new EncryptedFolderStorage(
    { directory: '/backup' },
    fileSystem,
  );
  await storage.upload('random-object-id', new Uint8Array([9, 8, 7]), {
    mimeType: 'image/jpeg',
    size: '3',
  });
  expect(fileSystem.writes).toEqual([
    ['/backup/random-object-id', new Uint8Array([9, 8, 7])],
    [
      '/backup/random-object-id.meta.json',
      '{"mimeType":"image/jpeg","size":"3"}',
    ],
  ]);
  expect(await storage.list()).toEqual(['random-object-id']);
});

test('encrypted folder storage removes both object and metadata files', async () => {
  const fileSystem = createFakeFileSystem();
  const storage = new EncryptedFolderStorage(
    { directory: '/backup' },
    fileSystem,
  );
  await storage.upload('object-1', new Uint8Array([1]));
  await storage.delete('object-1');
  await expect(storage.list()).resolves.toEqual([]);
});
