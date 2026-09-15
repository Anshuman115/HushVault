import { FolderStorageFileSystem } from '../storage/EncryptedFolderStorage';

const unavailable = async (): Promise<never> => {
  throw new Error('Folder export needs browser folder permission');
};

export async function prepareFolderExport(): Promise<string> {
  return unavailable();
}

export const folderExportFileSystem: FolderStorageFileSystem = {
  writeBytes: unavailable,
  writeText: unavailable,
  readBytes: unavailable,
  readText: unavailable,
  list: unavailable,
  remove: unavailable,
};
