import { NativeModules } from 'react-native';

export type LibraryItem = {
  id: string;
  name: string;
  kind: 'photo' | 'video';
  mimeType: string;
  size: number;
  takenAt: string;
  durationMs?: number;
  fileUri: string;
  thumbUri: string | null;
  state: 'onPhone' | 'uploaded';
  /** Account label of the storage space an uploaded item is on. */
  spaceLabel: string | null;
};

type NativeLocalLibrary = {
  importUris(
    uris: string[],
  ): Promise<{ added: LibraryItem[]; skipped: number; failed: number }>;
  list(): Promise<{ items: LibraryItem[]; order: string[] }>;
  setOrder(ids: string[]): Promise<void>;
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

export function deleteLibraryItem(id: string) {
  return native.deleteItem(id);
}
