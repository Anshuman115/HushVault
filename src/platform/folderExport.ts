import { bytesToBase64, base64ToBytes } from '../crypto/encoding';
import { FolderStorageFileSystem } from '../storage/EncryptedFolderStorage';

type NativeFileSystem = {
  DocumentDirectoryPath: string;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  writeFile(
    path: string,
    content: string,
    encoding: 'base64' | 'utf8',
  ): Promise<void>;
  readFile(path: string, encoding: 'base64' | 'utf8'): Promise<string>;
  readDir(path: string): Promise<Array<{ name: string }>>;
  unlink(path: string): Promise<void>;
};

function nativeFileSystem(): NativeFileSystem {
  const module = require('react-native-fs') as {
    default?: NativeFileSystem;
  } & NativeFileSystem;
  return module.default ?? module;
}

export async function prepareFolderExport(): Promise<string> {
  const RNFS = nativeFileSystem();
  const exportRoot = `${RNFS.DocumentDirectoryPath}/HushVaultExport`;
  if (!(await RNFS.exists(exportRoot))) await RNFS.mkdir(exportRoot);
  return exportRoot;
}

export const folderExportFileSystem: FolderStorageFileSystem = {
  async writeBytes(path, bytes) {
    const RNFS = nativeFileSystem();
    await RNFS.writeFile(path, bytesToBase64(bytes), 'base64');
  },
  async writeText(path, text) {
    const RNFS = nativeFileSystem();
    await RNFS.writeFile(path, text, 'utf8');
  },
  async readBytes(path) {
    const RNFS = nativeFileSystem();
    return base64ToBytes(await RNFS.readFile(path, 'base64'));
  },
  async readText(path) {
    const RNFS = nativeFileSystem();
    return RNFS.readFile(path, 'utf8');
  },
  async list(directory) {
    const RNFS = nativeFileSystem();
    if (!(await RNFS.exists(directory))) return [];
    return (await RNFS.readDir(directory)).map(entry => entry.name);
  },
  async remove(path) {
    const RNFS = nativeFileSystem();
    if (await RNFS.exists(path)) await RNFS.unlink(path);
  },
};
