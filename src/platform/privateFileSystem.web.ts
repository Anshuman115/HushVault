import { bytesToBase64 } from '../crypto/encoding';
import { PrivateFileSystem } from '../repositories/VaultRepository';

const databaseName = 'hushvault-local';
const storeName = 'vault-files';
const memoryFiles = new Map<string, string>();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName))
        request.result.createObjectStore(storeName);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Browser storage unavailable'));
  });
}

async function readFile(path: string): Promise<string | null> {
  if (typeof indexedDB === 'undefined') return memoryFiles.get(path) ?? null;
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database
      .transaction(storeName, 'readonly')
      .objectStore(storeName)
      .get(path);
    request.onsuccess = () =>
      resolve((request.result as string | undefined) ?? null);
    request.onerror = () =>
      reject(request.error || new Error('Browser storage read failed'));
  });
}

async function writeFile(path: string, content: string): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    memoryFiles.set(path, content);
    return;
  }
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = database
      .transaction(storeName, 'readwrite')
      .objectStore(storeName)
      .put(content, path);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error || new Error('Browser storage write failed'));
  });
}

async function removeFile(path: string): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    memoryFiles.delete(path);
    return;
  }
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = database
      .transaction(storeName, 'readwrite')
      .objectStore(storeName)
      .delete(path);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error || new Error('Browser storage delete failed'));
  });
}

const vaultRoot = 'vault';

function safePath(relativePath: string): string {
  if (relativePath.includes('..') || relativePath.startsWith('/'))
    throw new Error('Unsafe vault path');
  return `${vaultRoot}/${relativePath}`;
}

export const privateFileSystem: PrivateFileSystem = {
  async ensureVault() {
    return undefined;
  },
  async writeTextAtomic(relativePath, content) {
    await writeFile(safePath(relativePath), content);
  },
  async readText(relativePath) {
    const content = await readFile(safePath(relativePath));
    if (content === null) throw new Error('Vault file was not found');
    return content;
  },
  async exists(relativePath) {
    return (await readFile(safePath(relativePath))) !== null;
  },
  async delete(relativePath) {
    await removeFile(safePath(relativePath));
  },
  fileUri(relativePath) {
    return `file:///${safePath(relativePath)}`;
  },
};

const pickedFiles = new Map<string, File>();
let nextPickedFile = 0;

export function rememberPickedFile(file: File): string {
  const uri =
    typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : `web-file://${nextPickedFile++}`;
  pickedFiles.set(uri, file);
  return uri;
}

export async function readPickedBytes(uri: string): Promise<Uint8Array> {
  const file = pickedFiles.get(uri);
  if (!file) throw new Error('Selected file is no longer available');
  return new Uint8Array(await file.arrayBuffer());
}

export function bytesToDataUri(bytes: Uint8Array, mimeType: string): string {
  return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
}

export function clearPickedFile(uri: string): void {
  pickedFiles.delete(uri);
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}

const previewBlobs = new Map<string, Blob>();

export async function writeTempPlaintext(
  bytes: Uint8Array,
  _extension: string,
): Promise<string> {
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer]);
  const uri = URL.createObjectURL(blob);
  previewBlobs.set(uri, blob);
  return uri;
}

export async function deleteTempPlaintext(uri: string): Promise<void> {
  previewBlobs.delete(uri);
  URL.revokeObjectURL(uri);
}
