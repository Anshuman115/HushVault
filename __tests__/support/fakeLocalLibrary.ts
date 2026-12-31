import type { Rotation } from '../../src/domain/rotation';
import type { RemovalResult } from '../../src/domain/removalResult';
import type {
  Library,
  LibraryChange,
  LibraryFolder,
  LibraryItem,
} from '../../src/platform/localLibrary';

// In-memory stand-in for the native LocalLibrary module. Mock the facade with
// jest.mock('../src/platform/localLibrary', () => require('./support/fakeLocalLibrary')).
// Like the native module it emits one change event after every edit; seeding does not, so a test that seeds after
// the library was loaded calls emitLibraryChanges.

type Source = {
  name: string;
  kind: 'photo' | 'video' | 'document';
  digest: string;
  takenAt?: string;
};

let sources = new Map<string, Source>();
let items: LibraryItem[] = [];
let order: string[] = [];
let folders: LibraryFolder[] = [];
let digests = new Map<string, string>();
let counter = 0;
let exported: string[] = [];
let exportFailures = new Map<string, string>();
let sharedUris: string[] = [];
const sharedListeners = new Set<() => void>();
let mediaStoreUris = new Set<string>();
let declineDelete = false;
let locationKept = true;
let deleteRequests: string[][] = [];
let version = 0;
let published: Library = { version, items: [], order: [], folders: [] };
const changeListeners = new Set<(change: LibraryChange) => void>();

/** Sends the change from the library as it was last read or announced to the library as it is now, if there is one. */
export function emitLibraryChanges() {
  const before = new Map(published.items.map(item => [item.id, item]));
  const after = new Set(items.map(item => item.id));
  const changed = items.filter(item => before.get(item.id) !== item);
  const removed = [...before.keys()].filter(id => !after.has(id));
  const added = changed.filter(item => !before.has(item.id)).map(i => i.id);
  const expectedOrder = [
    ...published.order.filter(id => after.has(id)),
    ...added,
  ];
  const sameOrder = JSON.stringify(order) === JSON.stringify(expectedOrder);
  const sameFolders =
    JSON.stringify(folders) === JSON.stringify(published.folders);
  if (!changed.length && !removed.length && sameOrder && sameFolders) return;
  version += 1;
  const change: LibraryChange = {
    version,
    items: changed,
    removed,
    ...(sameOrder ? {} : { order: order.slice() }),
    ...(sameFolders ? {} : { folders: folders.map(f => ({ ...f })) }),
  };
  published = snapshot();
  sendLibraryChange(change);
}

/** Delivers `change` as the native module's event does, whatever the fake library holds. */
export function sendLibraryChange(change: LibraryChange) {
  changeListeners.forEach(listener => listener(change));
}

function snapshot(): Library {
  return {
    version,
    items: items.slice(),
    order: order.slice(),
    folders: folders.map(folder => ({ ...folder })),
  };
}

export function onLibraryChanged(listener: (change: LibraryChange) => void) {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function resetLibrary() {
  version = 0;
  sharedUris = [];
  sharedListeners.clear();
  mediaStoreUris = new Set();
  declineDelete = false;
  locationKept = true;
  deleteRequests = [];
  sources = new Map();
  items = [];
  order = [];
  folders = [];
  digests = new Map();
  counter = 0;
  exported = [];
  exportFailures = new Map();
  published = snapshot();
  openPdf.mockClear();
  renderPdfPage.mockClear();
  closePdf.mockClear();
}

export function seedFolder(id: string, name: string, itemIds: string[] = []) {
  folders.push({ id, name, itemIds, coverId: null });
}

/** Another app shares `uris` to HushVault; a running app is told. */
export function shareUris(uris: string[]) {
  sharedUris.push(...uris);
  sharedListeners.forEach(listener => listener());
}

export async function takeSharedUris() {
  const taken = sharedUris;
  sharedUris = [];
  return taken;
}

export function onSharedUris(listener: () => void) {
  sharedListeners.add(listener);
  return () => {
    sharedListeners.delete(listener);
  };
}

/** Makes the original of a picked URI deletable; others cannot be mapped to the media store. */
export function addMediaStoreOriginal(uri: string) {
  mediaStoreUris.add(uri);
}

/** The user refuses the media location permission. */
export function refuseMediaLocation() {
  locationKept = false;
}

/** The user declines Android's delete confirmation. */
export function declineDeleteRequests() {
  declineDelete = true;
}

/** The URIs of every delete request made, one list per request. */
export function deleteRequestsMade() {
  return deleteRequests.map(uris => uris.slice());
}

export async function deleteOriginals(uris: string[]) {
  deleteRequests.push(uris);
  const mapped = uris.filter(uri => mediaStoreUris.has(uri)).length;
  if (!mapped) return { deleted: 0, notDeleted: uris.length };
  if (declineDelete) return null;
  return { deleted: mapped, notDeleted: uris.length - mapped };
}

/** Makes a picked URI importable. */
export function addSource(uri: string, source: Source) {
  sources.set(uri, source);
}

export function seedItem(
  partial: Pick<LibraryItem, 'id' | 'name'> & Partial<LibraryItem>,
) {
  items.push({
    favourite: false,
    rotation: 0,
    kind: 'photo',
    mimeType: 'image/jpeg',
    size: 1024,
    // Each item is one second older than the one seeded before, so Newest first lists them in seeded order.
    takenAt: new Date(Date.UTC(2024, 0, 1) - items.length * 1000).toISOString(),
    fileUri: `file:///library/media/${partial.id}.jpg`,
    thumbUri: `file:///library/thumbs/${partial.id}.jpg`,
    state: 'onPhone',
    spaceLabel: null,
    spaceConnected: false,
    ...partial,
  });
  order.push(partial.id);
  digests.set(partial.id, `digest-${partial.id}`);
}

/** The On phone items among `ids`, in library order. */
export function onPhoneAmong(ids: string[]) {
  return items
    .filter(item => item.state === 'onPhone' && ids.includes(item.id))
    .map(item => item.id);
}

export function markUploaded(ids: string[], spaceLabel: string) {
  items = items.map(item =>
    ids.includes(item.id) ? { ...item, state: 'uploaded', spaceLabel } : item,
  );
  emitLibraryChanges();
}

function setState(id: string, change: Partial<LibraryItem>) {
  items = items.map(item => (item.id === id ? { ...item, ...change } : item));
}

export function markDownloaded(id: string) {
  setState(id, { state: 'uploaded' });
  emitLibraryChanges();
}

function dropItem(id: string) {
  items = items.filter(item => item.id !== id);
  order = order.filter(value => value !== id);
  folders = folders.map(folder => ({
    ...folder,
    itemIds: folder.itemIds.filter(value => value !== id),
    coverId: folder.coverId === id ? null : folder.coverId,
  }));
  digests.delete(id);
}

const removals = {
  // Remove from phone: Uploaded only.
  phone: {
    applies: (item: LibraryItem) => item.state === 'uploaded',
    apply: (id: string) => setState(id, { state: 'cloudOnly' }),
  },
  // Remove from cloud: Uploaded only, and the space must be connected.
  cloud: {
    applies: (item: LibraryItem) =>
      item.state === 'uploaded' && item.spaceConnected,
    apply: (id: string) => setState(id, { state: 'onPhone', spaceLabel: null }),
  },
  // Delete from both: any state, but a cloud copy needs its space connected.
  both: {
    applies: (item: LibraryItem) =>
      item.state === 'onPhone' || item.spaceConnected,
    apply: dropItem,
  },
};

/**
 * Applies a removal the way the native side does: ids the action does not apply to are skipped,
 * ids in `failures` fail with their reason and stay unchanged, the rest are done.
 */
export function removeItems(
  ids: string[],
  action: keyof typeof removals,
  failures: Map<string, string> = new Map(),
): RemovalResult {
  const { applies, apply } = removals[action];
  const result: RemovalResult = {
    done: [],
    skipped: [],
    failed: [],
    cancelled: [],
  };
  for (const id of new Set(ids)) {
    const item = items.find(value => value.id === id);
    if (!item || !applies(item)) result.skipped.push(id);
    else if (failures.has(id))
      result.failed.push({ id, reason: failures.get(id)! });
    else {
      apply(id);
      result.done.push(id);
    }
  }
  emitLibraryChanges();
  return result;
}

export function flushCatalogPublish() {}

export async function setFavourite(id: string, favourite: boolean) {
  setState(id, { favourite });
  emitLibraryChanges();
}

const nextRotation = (rotation: Rotation) =>
  ((rotation + 90) % 360) as Rotation;

export async function rotateItem(id: string) {
  const item = items.find(value => value.id === id)!;
  if (item.kind !== 'photo') throw new Error('Only a photo can be rotated');
  setState(id, { rotation: nextRotation(item.rotation) });
  emitLibraryChanges();
}

export async function renameItem(id: string, name: string) {
  if (!name.trim()) throw new Error('A name is required');
  setState(id, { name: name.trim() });
  emitLibraryChanges();
}

export async function importMedia(uris: string[], folderId?: string) {
  const added: LibraryItem[] = [];
  const stored: string[] = [];
  let skipped = 0;
  for (const uri of uris) {
    const source = sources.get(uri);
    if (!source) {
      skipped += 1;
      continue;
    }
    stored.push(uri);
    if ([...digests.values()].includes(source.digest)) {
      skipped += 1;
      continue;
    }
    const id = `imported-${(counter += 1)}`;
    seedItem({
      id,
      name: source.name,
      kind: source.kind,
      mimeType: source.kind === 'photo' ? 'image/jpeg' : 'video/mp4',
      takenAt: source.takenAt ?? '2025-01-01T00:00:00.000Z',
    });
    digests.set(id, source.digest);
    if (folderId)
      editFolder(folderId, folder => ({
        ...folder,
        itemIds: [...folder.itemIds, id],
      }));
    added.push(items[items.length - 1]);
  }
  emitLibraryChanges();
  return { added, stored, skipped, failed: 0, cancelled: 0, locationKept };
}

export async function listLibrary() {
  published = snapshot();
  return published;
}

function editFolder(
  id: string,
  change: (folder: LibraryFolder) => LibraryFolder,
) {
  if (!folders.some(folder => folder.id === id))
    throw new Error(`Unknown folder ${id}`);
  folders = folders.map(folder => (folder.id === id ? change(folder) : folder));
}

export async function createFolder(name: string) {
  const folder = {
    id: `folder-${(counter += 1)}`,
    name,
    itemIds: [],
    coverId: null,
  };
  folders.push(folder);
  emitLibraryChanges();
  return { ...folder };
}

export async function renameFolder(id: string, name: string) {
  editFolder(id, folder => ({ ...folder, name }));
  emitLibraryChanges();
}

export async function deleteFolder(id: string) {
  const folder = folders.find(candidate => candidate.id === id);
  if (folder?.itemIds.length)
    throw new Error('Only an empty folder can be deleted');
  folders = folders.filter(candidate => candidate.id !== id);
  emitLibraryChanges();
}

function addMembers(id: string, itemIds: string[]) {
  editFolder(id, folder => ({
    ...folder,
    itemIds: [
      ...folder.itemIds,
      ...itemIds.filter(value => !folder.itemIds.includes(value)),
    ],
  }));
}

function removeMembers(id: string, itemIds: string[]) {
  editFolder(id, folder => ({
    ...folder,
    itemIds: folder.itemIds.filter(value => !itemIds.includes(value)),
    coverId:
      folder.coverId && itemIds.includes(folder.coverId)
        ? null
        : folder.coverId,
  }));
}

export async function addToFolder(id: string, itemIds: string[]) {
  addMembers(id, itemIds);
  emitLibraryChanges();
}

export async function removeFromFolder(id: string, itemIds: string[]) {
  removeMembers(id, itemIds);
  emitLibraryChanges();
}

export async function moveToFolder(
  fromId: string,
  toId: string,
  itemIds: string[],
) {
  if (fromId === toId) throw new Error('Choose another folder');
  for (const id of [fromId, toId])
    if (!folders.some(folder => folder.id === id))
      throw new Error(`Unknown folder ${id}`);
  removeMembers(fromId, itemIds);
  addMembers(toId, itemIds);
  emitLibraryChanges();
}

export async function setFolderOrder(ids: string[]) {
  folders = ids.map(id => folders.find(folder => folder.id === id)!);
  emitLibraryChanges();
}

export async function setFolderCover(id: string, itemId: string) {
  editFolder(id, folder => ({ ...folder, coverId: itemId }));
  emitLibraryChanges();
}

export async function setLibraryOrder(ids: string[]) {
  order = ids.slice();
  emitLibraryChanges();
}

export async function removeFromPhone(ids: string[]) {
  return removeItems(ids, 'phone');
}

/** The ids exported to the phone since the last reset, in order. */
export function exportedIds() {
  return exported.slice();
}

/** Makes exporting `id` fail with `reason`. */
export function failExport(id: string, reason: string) {
  exportFailures.set(id, reason);
}

/** Exports the way the native side does: Cloud only ids are skipped, failing ids report their reason. */
export async function exportToPhone(ids: string[]): Promise<RemovalResult> {
  const result: RemovalResult = {
    done: [],
    skipped: [],
    failed: [],
    cancelled: [],
  };
  for (const id of new Set(ids)) {
    const item = items.find(value => value.id === id);
    if (!item || item.state === 'cloudOnly') result.skipped.push(id);
    else if (exportFailures.has(id))
      result.failed.push({ id, reason: exportFailures.get(id)! });
    else {
      exported.push(id);
      result.done.push(id);
    }
  }
  return result;
}

/** The pages `openPdf` reports; a PDF that cannot be opened rejects instead. */
export const openPdf = jest.fn(
  async (_id: string): Promise<Array<{ w: number; h: number }>> => [],
);
export const renderPdfPage = jest.fn(
  async (id: string, page: number, widthPx: number) =>
    `file:///cache/pdf/${id}-${page}-${widthPx}.jpg`,
);
export const closePdf = jest.fn(async () => undefined);

/** Records that Cancel was pressed for the running import or export. */
export const cancelJob = jest.fn(async () => undefined);
