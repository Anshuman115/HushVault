import { NativeModules } from 'react-native';
import type { RemovalResult } from '../domain/removalResult';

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
  state: 'onPhone' | 'uploaded' | 'cloudOnly';
  /** Account label of the storage space an uploaded or Cloud only item is on. */
  spaceLabel: string | null;
  /** True when the item's storage space is connected on this phone. */
  spaceConnected: boolean;
};

type NativeLocalLibrary = {
  importUris(
    uris: string[],
  ): Promise<{ added: LibraryItem[]; skipped: number; failed: number }>;
  list(): Promise<{ items: LibraryItem[]; order: string[] }>;
  setOrder(ids: string[]): Promise<void>;
  removeFromPhone(ids: string[]): Promise<RemovalResult>;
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

/** Deletes the local file of Uploaded items and keeps their thumbnails; they become Cloud only. */
export function removeFromPhone(ids: string[]) {
  return native.removeFromPhone(ids);
}
