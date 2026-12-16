import { NativeModules } from 'react-native';

export type LibraryItem = {
  id: string;
  name: string;
  kind: 'photo' | 'video';
  mimeType: string;
  size: number;
  takenAt: string;
  importedAt: string;
  durationMs?: number;
  digest: string;
  hasLocalCopy: boolean;
  spaceKey: string | null;
  pendingSpaceKey: string | null;
  fileUri: string | null;
  thumbUri: string | null;
};

type NativeLocalLibrary = {
  importUris(
    uris: string[],
  ): Promise<{ added: LibraryItem[]; skipped: number }>;
  list(): Promise<{ items: LibraryItem[]; order: string[] }>;
  setOrder(ids: string[]): Promise<void>;
  removeLocalCopy(id: string): Promise<void>;
  deleteItem(id: string): Promise<void>;
};

const native = NativeModules.LocalLibrary as NativeLocalLibrary;

export function importMedia(uris: string[]) {
  return native.importUris(uris);
}

export function listLibrary() {
  return native.list();
}

export function setLibraryOrder(ids: string[]) {
  return native.setOrder(ids);
}

export function removeLocalCopy(id: string) {
  return native.removeLocalCopy(id);
}

export function deleteLibraryItem(id: string) {
  return native.deleteItem(id);
}
