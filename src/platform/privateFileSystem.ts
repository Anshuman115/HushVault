import RNFS from 'react-native-fs';
import { base64ToBytes, bytesToBase64 } from '../crypto/encoding';
import { PrivateFileSystem } from '../repositories/VaultRepository';
import { secureRandomBytes } from '../crypto/random';

const vaultRoot = `${RNFS.DocumentDirectoryPath}/HushVaultData`;
const objectRoot = `${vaultRoot}/objects`;
const backupRoot = `${vaultRoot}/backups`;
const previewRoot = `${RNFS.CachesDirectoryPath}/hushvault-preview`;

function absolute(relativePath: string): string {
  if (relativePath.includes('..') || relativePath.startsWith('/'))
    throw new Error('Unsafe vault path');
  return `${vaultRoot}/${relativePath}`;
}

export const privateFileSystem: PrivateFileSystem = {
  async ensureVault() {
    await RNFS.mkdir(objectRoot);
    await RNFS.mkdir(backupRoot);
    const nomedia = `${vaultRoot}/.nomedia`;
    if (!(await RNFS.exists(nomedia)))
      await RNFS.writeFile(nomedia, '', 'utf8');
    await cleanupPreviewCache();
  },
  async writeTextAtomic(relativePath, content) {
    const path = absolute(relativePath);
    const temporary = `${path}.tmp-${Date.now()}`;
    await RNFS.writeFile(temporary, content, 'utf8');
    await RNFS.moveFile(temporary, path);
  },
  async readText(relativePath) {
    return RNFS.readFile(absolute(relativePath), 'utf8');
  },
  async exists(relativePath) {
    return RNFS.exists(absolute(relativePath));
  },
  async delete(relativePath) {
    const path = absolute(relativePath);
    if (await RNFS.exists(path)) await RNFS.unlink(path);
  },
  fileUri(relativePath) {
    return `file://${absolute(relativePath)}`;
  },
};

async function cleanupPreviewCache(): Promise<void> {
  if (!(await RNFS.exists(previewRoot))) return;
  const entries = await RNFS.readDir(previewRoot);
  await Promise.all(
    entries
      .filter(entry => entry.isFile())
      .map(entry => RNFS.unlink(entry.path).catch(() => undefined)),
  );
}

export async function readPickedBytes(path: string): Promise<Uint8Array> {
  const base64 = await RNFS.readFile(path.replace(/^file:\/\//, ''), 'base64');
  return base64ToBytes(base64);
}

export function bytesToDataUri(bytes: Uint8Array, mimeType: string): string {
  return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
}

/**
 * Writes decrypted bytes to a plaintext temp file so a native player can
 * stream it (large video would otherwise have to be held as one base64
 * string in JS memory). Caller must delete it via deleteTempPlaintext as
 * soon as playback ends.
 */
export async function writeTempPlaintext(
  bytes: Uint8Array,
  extension: string,
): Promise<string> {
  if (!(await RNFS.exists(previewRoot))) await RNFS.mkdir(previewRoot);
  const name = bytesToBase64(secureRandomBytes(12))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  const path = `${previewRoot}/${name}.${extension}`;
  await RNFS.writeFile(path, bytesToBase64(bytes), 'base64');
  return `file://${path}`;
}

export async function deleteTempPlaintext(uri: string): Promise<void> {
  const path = uri.replace(/^file:\/\//, '');
  if (await RNFS.exists(path)) await RNFS.unlink(path);
}
