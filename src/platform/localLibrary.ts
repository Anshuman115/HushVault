import {
  AppState,
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
} from 'react-native';
import type { Rotation } from '../domain/rotation';
import type { RemovalResult } from '../domain/removalResult';
import { publishCatalog } from './cloudVault';
import { withSystemDialog } from './systemDialog';

export type LibraryItem = {
  id: string;
  name: string;
  favourite: boolean;
  /** Clockwise degrees a photo is shown turned; the file is unchanged. */
  rotation: Rotation;
  kind: 'photo' | 'video' | 'document';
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

/** An album; an item can be in any number of folders. */
export type LibraryFolder = {
  id: string;
  name: string;
  itemIds: string[];
  /** The item shown as the folder's cover; null shows the newest item. */
  coverId: string | null;
};

/** The whole library, as of `version`. */
export type Library = {
  version: number;
  items: LibraryItem[];
  order: string[];
  folders: LibraryFolder[];
};

/**
 * What one save changed in the library, as of `version`: `items` are new or different, `removed` are gone. The order
 * is the old one without the removed items plus the new items at the end unless `order` says otherwise.
 */
export type LibraryChange = {
  version: number;
  items: LibraryItem[];
  removed: string[];
  order?: string[];
  folders?: LibraryFolder[];
};

type NativeLocalLibrary = {
  importUris(
    uris: string[],
    folderId: string | null,
  ): Promise<{
    added: LibraryItem[];
    stored: string[];
    skipped: number;
    failed: number;
    cancelled: number;
  }>;
  takeSharedUris(): Promise<string[]>;
  deleteOriginals(
    uris: string[],
  ): Promise<{ deleted: number; notDeleted: number }>;
  list(): Promise<Library>;
  setOrder(ids: string[]): Promise<void>;
  setFavourite(id: string, favourite: boolean): Promise<void>;
  rotateItem(id: string): Promise<void>;
  renameItem(id: string, name: string): Promise<void>;
  removeFromPhone(ids: string[]): Promise<RemovalResult>;
  exportToPhone(ids: string[]): Promise<RemovalResult>;
  openPdf(id: string): Promise<Array<{ w: number; h: number }>>;
  renderPdfPage(id: string, page: number, widthPx: number): Promise<string>;
  closePdf(): Promise<void>;
  cancelJob(): Promise<void>;
  createFolder(name: string): Promise<LibraryFolder>;
  renameFolder(id: string, name: string): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  addToFolder(id: string, itemIds: string[]): Promise<void>;
  removeFromFolder(id: string, itemIds: string[]): Promise<void>;
  moveToFolder(fromId: string, toId: string, itemIds: string[]): Promise<void>;
  setFolderOrder(ids: string[]): Promise<void>;
  setFolderCover(id: string, itemId: string): Promise<void>;
};

const native = NativeModules.LocalLibrary as NativeLocalLibrary;

/**
 * New items go into the folder `folderId` when it is given. `stored` lists the picked URIs whose content is in
 * the vault, added now or already there; unsupported and unreadable ones are not in it. `cancelled` counts the
 * picked URIs not started after `cancelJob`. Reports `import` progress.
 * Without the media location permission Android blanks the GPS location in the files it hands over, so it is asked
 * for first; `locationKept` is false when the user refuses.
 */
export async function importMedia(uris: string[], folderId?: string) {
  const answer = await withSystemDialog(() =>
    PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_MEDIA_LOCATION,
    ),
  );
  const result = await native.importUris(uris, folderId ?? null);
  return {
    ...result,
    locationKept: answer === PermissionsAndroid.RESULTS.GRANTED,
  };
}

/** The photos, videos and PDFs other apps shared to HushVault since the last call; they are forgotten once returned. */
export function takeSharedUris() {
  return native.takeSharedUris();
}

/** Calls `listener` when a new share arrives while the app runs; returns the way to stop. */
export function onSharedUris(listener: () => void) {
  const subscription = DeviceEventEmitter.addListener(
    'HushVaultShared',
    listener,
  );
  return () => subscription.remove();
}

/**
 * Asks Android to delete the picked or shared originals in one request that the user confirms. Originals that are
 * not photos or videos of the media store are counted as not deleted; resolves null when the user declines the request.
 */
export async function deleteOriginals(uris: string[]) {
  try {
    return await withSystemDialog(() => native.deleteOriginals(uris));
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'E_CANCELLED'
    )
      return null;
    throw error;
  }
}

export function listLibrary() {
  return native.list();
}

/** Calls `listener` with every change to the library, whatever made it; returns the way to stop. */
export function onLibraryChanged(listener: (change: LibraryChange) => void) {
  const subscription = DeviceEventEmitter.addListener(
    'HushVaultLibraryChanged',
    listener,
  );
  return () => subscription.remove();
}

export function setLibraryOrder(ids: string[]) {
  return edited(native.setOrder(ids));
}

/** Deletes the local file of Phone and cloud items and keeps their thumbnails; they become Cloud only. */
export function removeFromPhone(ids: string[]) {
  return native.removeFromPhone(ids);
}

/**
 * Saves copies of the items with a local copy to Pictures/HushVault (photos) or Movies/HushVault (videos); Cloud only
 * items are skipped. A copy that fails leaves no file behind. The copies are outside the vault.
 * Reports `export` progress.
 */
export function exportToPhone(ids: string[]) {
  return native.exportToPhone(ids);
}

/** Stops the running import or export before its next item; the items it finished stay done. */
export function cancelJob() {
  return native.cancelJob();
}

const PUBLISH_DELAY_MS = 3000;
let publishTimer: ReturnType<typeof setTimeout> | undefined;
let publishPending = false;

function scheduleCatalogPublish() {
  publishPending = true;
  clearTimeout(publishTimer);
  publishTimer = setTimeout(flushCatalogPublish, PUBLISH_DELAY_MS);
}

/** Publishes a pending catalog edit at once, for example when the app goes to the background or the vault locks. */
export function flushCatalogPublish() {
  clearTimeout(publishTimer);
  publishTimer = undefined;
  if (!publishPending) return;
  publishPending = false;
  publishCatalog().catch(() => undefined);
}

AppState.addEventListener('change', state => {
  if (state !== 'active') flushCatalogPublish();
});

// A catalog edit is on the phone once the native call resolves. The cloud copy follows about 3 seconds after the
// last edit, or at once when the app goes to the background or the vault locks. A publish that fails is sent by
// the next catalog write, so the failure is not the caller's to handle.
async function edited<T>(edit: Promise<T>): Promise<T> {
  const result = await edit;
  scheduleCatalogPublish();
  return result;
}

export function setFavourite(id: string, favourite: boolean) {
  return edited(native.setFavourite(id, favourite));
}

/** Opens a PDF for the viewer and returns the width and height of each page; rejects a protected or damaged one. */
export function openPdf(id: string) {
  return native.openPdf(id);
}

/** The file URI of a page of the open PDF as a JPEG `widthPx` wide; drawn once, then kept until `closePdf`. */
export function renderPdfPage(id: string, page: number, widthPx: number) {
  return native.renderPdfPage(id, page, widthPx);
}

/** Closes the open PDF and deletes the pages drawn from it. */
export function closePdf() {
  return native.closePdf();
}

/** Turns a photo 90 degrees clockwise. */
export function rotateItem(id: string) {
  return edited(native.rotateItem(id));
}

/** The name is trimmed and must not be empty. */
export function renameItem(id: string, name: string) {
  return edited(native.renameItem(id, name));
}

/** The name is trimmed and must not be empty. */
export function createFolder(name: string) {
  return edited(native.createFolder(name));
}

export function renameFolder(id: string, name: string) {
  return edited(native.renameFolder(id, name));
}

/** Rejects while the folder holds items. */
export function deleteFolder(id: string) {
  return edited(native.deleteFolder(id));
}

export function addToFolder(id: string, itemIds: string[]) {
  return edited(native.addToFolder(id, itemIds));
}

export function removeFromFolder(id: string, itemIds: string[]) {
  return edited(native.removeFromFolder(id, itemIds));
}

/** One edit: the items leave `fromId` and join `toId`; the folders differ. */
export function moveToFolder(fromId: string, toId: string, itemIds: string[]) {
  return edited(native.moveToFolder(fromId, toId, itemIds));
}

/** The order of the folders is the Custom order; `ids` are all the folders, in the new order. */
export function setFolderOrder(ids: string[]) {
  return edited(native.setFolderOrder(ids));
}

/** The item must be in the folder. */
export function setFolderCover(id: string, itemId: string) {
  return edited(native.setFolderCover(id, itemId));
}
