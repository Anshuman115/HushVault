import type { LibraryItem } from '../../src/platform/localLibrary';

// In-memory stand-in for the native LocalLibrary module. Mock the facade with
// jest.mock('../src/platform/localLibrary', () => require('./support/fakeLocalLibrary')).

type Source = {
  name: string;
  kind: 'photo' | 'video';
  digest: string;
  takenAt?: string;
};

let sources = new Map<string, Source>();
let items: LibraryItem[] = [];
let order: string[] = [];
let counter = 0;

export function resetLibrary() {
  sources = new Map();
  items = [];
  order = [];
  counter = 0;
}

/** Makes a picked URI importable. */
export function addSource(uri: string, source: Source) {
  sources.set(uri, source);
}

export function seedItem(
  partial: Pick<LibraryItem, 'id' | 'name'> & Partial<LibraryItem>,
) {
  items.push({
    kind: 'photo',
    mimeType: 'image/jpeg',
    size: 1024,
    takenAt: '2024-01-01T00:00:00.000Z',
    importedAt: '2024-01-01T00:00:00.000Z',
    digest: `digest-${partial.id}`,
    hasLocalCopy: true,
    spaceKey: null,
    pendingSpaceKey: null,
    fileUri: `file:///library/media/${partial.id}.jpg`,
    thumbUri: `file:///library/thumbs/${partial.id}.jpg`,
    ...partial,
  });
  order.push(partial.id);
}

export async function importMedia(uris: string[]) {
  const added: LibraryItem[] = [];
  let skipped = 0;
  for (const uri of uris) {
    const source = sources.get(uri);
    if (!source || items.some(item => item.digest === source.digest)) {
      skipped += 1;
      continue;
    }
    const id = `imported-${(counter += 1)}`;
    seedItem({
      id,
      name: source.name,
      kind: source.kind,
      mimeType: source.kind === 'photo' ? 'image/jpeg' : 'video/mp4',
      digest: source.digest,
      takenAt: source.takenAt ?? '2025-01-01T00:00:00.000Z',
    });
    added.push(items[items.length - 1]);
  }
  return { added, skipped };
}

export async function listLibrary() {
  return { items: items.slice(), order: order.slice() };
}

export async function setLibraryOrder(ids: string[]) {
  order = ids.slice();
}

export async function removeLocalCopy(id: string) {
  items = items.map(item =>
    item.id === id ? { ...item, hasLocalCopy: false, fileUri: null } : item,
  );
}

export async function deleteLibraryItem(id: string) {
  items = items.filter(item => item.id !== id);
  order = order.filter(value => value !== id);
}
