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
let digests = new Map<string, string>();
let counter = 0;

export function resetLibrary() {
  sources = new Map();
  items = [];
  order = [];
  digests = new Map();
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

export function onPhoneIds() {
  return items.filter(item => item.state === 'onPhone').map(item => item.id);
}

export function markUploaded(ids: string[], spaceLabel: string) {
  items = items.map(item =>
    ids.includes(item.id) ? { ...item, state: 'uploaded', spaceLabel } : item,
  );
}

function setState(id: string, change: Partial<LibraryItem>) {
  items = items.map(item => (item.id === id ? { ...item, ...change } : item));
}

export function markCloudOnly(id: string) {
  setState(id, { state: 'cloudOnly' });
}

export function markOnPhone(id: string) {
  setState(id, { state: 'onPhone', spaceLabel: null });
}

export function markDownloaded(id: string) {
  setState(id, { state: 'uploaded' });
}

export function dropItem(id: string) {
  items = items.filter(item => item.id !== id);
  order = order.filter(value => value !== id);
  digests.delete(id);
}

export async function importMedia(uris: string[]) {
  const added: LibraryItem[] = [];
  let skipped = 0;
  for (const uri of uris) {
    const source = sources.get(uri);
    if (!source || [...digests.values()].includes(source.digest)) {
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
    added.push(items[items.length - 1]);
  }
  return { added, skipped, failed: 0 };
}

export async function listLibrary() {
  return { items: items.slice(), order: order.slice() };
}

export async function setLibraryOrder(ids: string[]) {
  order = ids.slice();
}

export async function removeFromPhone(id: string) {
  markCloudOnly(id);
}
