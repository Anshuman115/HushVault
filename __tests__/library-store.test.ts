import { act, renderHook } from '@testing-library/react-native';
import {
  getLibrary,
  loadLibrary,
  useLibraryById,
  useLibraryFolders,
} from '../src/platform/libraryStore';
import type { Library } from '../src/platform/localLibrary';
import * as library from './support/fakeLocalLibrary';
import {
  addSource,
  removeItems,
  resetLibrary,
  seedFolder,
  seedItem,
  sendLibraryChange,
  setFavourite,
  setLibraryOrder,
} from './support/fakeLocalLibrary';

jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);

beforeEach(() => {
  resetLibrary();
  ['a', 'b', 'c'].forEach(id => seedItem({ id, name: `${id}.jpg` }));
  seedFolder('trips', 'Trips', ['a']);
});

afterEach(() => jest.restoreAllMocks());

const ids = () => getLibrary().items.map(item => item.id);

test('nothing is loaded before the first load', () => {
  expect(getLibrary().loaded).toBe(false);
  expect(getLibrary().items).toEqual([]);
});

test('a load reads the whole library once, however many callers ask meanwhile', async () => {
  const list = jest.spyOn(library, 'listLibrary');

  await Promise.all([loadLibrary(), loadLibrary()]);

  expect(list).toHaveBeenCalledTimes(1);
  expect(getLibrary()).toMatchObject({ loaded: true, error: null });
  expect(ids()).toEqual(['a', 'b', 'c']);
  expect(getLibrary().byId.get('b')!.name).toBe('b.jpg');
  expect(getLibrary().order).toEqual(['a', 'b', 'c']);
  expect(getLibrary().folders.map(folder => folder.id)).toEqual(['trips']);
});

test('a failed load keeps what was loaded and says why, and a retry clears it', async () => {
  await loadLibrary();
  jest
    .spyOn(library, 'listLibrary')
    .mockRejectedValueOnce(new Error('The library is locked'));

  await loadLibrary();
  expect(getLibrary().error).toBe('The library is locked');
  expect(ids()).toEqual(['a', 'b', 'c']);

  await loadLibrary();
  expect(getLibrary().error).toBeNull();
});

test('a failed reload still applies the changes that arrived during it', async () => {
  await loadLibrary();
  let fail!: (error: Error) => void;
  jest.spyOn(library, 'listLibrary').mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject;
    }),
  );
  const reload = loadLibrary();
  await setFavourite('b', true);

  fail(new Error('The library is locked'));
  await reload;

  expect(getLibrary().error).toBe('The library is locked');
  expect(getLibrary().byId.get('b')!.favourite).toBe(true);
});

test('an edit changes only the item it is about', async () => {
  await loadLibrary();
  const before = getLibrary();

  await setFavourite('b', true);

  const after = getLibrary();
  expect(after.byId.get('b')!.favourite).toBe(true);
  expect(after.byId.get('a')).toBe(before.byId.get('a'));
  expect(after.byId.get('c')).toBe(before.byId.get('c'));
  expect(after.items).not.toBe(before.items);
  expect(after.order).toBe(before.order);
  expect(after.folders).toBe(before.folders);
  expect(ids()).toEqual(['a', 'b', 'c']);
});

test('added items go to the end, removed ones leave, and an explicit order replaces the order', async () => {
  addSource('content://d', { name: 'd.jpg', kind: 'photo', digest: 'dd' });
  await loadLibrary();

  await library.importMedia(['content://d']);
  expect(ids()).toEqual(['a', 'b', 'c', 'imported-1']);
  expect(getLibrary().order).toEqual(['a', 'b', 'c', 'imported-1']);

  removeItems(['b'], 'both');
  expect(ids()).toEqual(['a', 'c', 'imported-1']);
  expect(getLibrary().byId.has('b')).toBe(false);
  expect(getLibrary().order).toEqual(['a', 'c', 'imported-1']);

  await setLibraryOrder(['imported-1', 'a', 'c']);
  expect(getLibrary().order).toEqual(['imported-1', 'a', 'c']);
  expect(ids()).toEqual(['a', 'c', 'imported-1']);
});

test('a folder edit changes the folders and leaves the items alone', async () => {
  await loadLibrary();
  const before = getLibrary();

  await library.addToFolder('trips', ['b']);

  expect(getLibrary().folders[0].itemIds).toEqual(['a', 'b']);
  expect(getLibrary().items).toBe(before.items);
  expect(getLibrary().byId).toBe(before.byId);
  expect(getLibrary().order).toBe(before.order);
});

test('a change older than the library is ignored', async () => {
  await loadLibrary();
  await setFavourite('a', true);
  const current = getLibrary();

  sendLibraryChange({
    version: current.version,
    items: [{ ...current.byId.get('a')!, favourite: false }],
    removed: [],
  });

  expect(getLibrary()).toBe(current);
});

// What the native read returned before a change that was saved while the read was on its way.
async function loadWhile(read: Library, changes: () => Promise<void> | void) {
  let finish!: () => void;
  jest
    .spyOn(library, 'listLibrary')
    .mockReturnValueOnce(
      new Promise(resolve => (finish = () => resolve(read))),
    );
  const loading = loadLibrary();
  await changes();
  finish();
  await loading;
}

test('a change that arrives during a load is applied after it', async () => {
  const read = await library.listLibrary();

  await loadWhile(read, () => setFavourite('a', true));

  expect(getLibrary().byId.get('a')!.favourite).toBe(true);
  expect(getLibrary().version).toBe(1);
});

test('a change the load already holds is not applied over it', async () => {
  const read = await library.listLibrary();

  await loadWhile({ ...read, version: 5 }, () =>
    sendLibraryChange({
      version: 4,
      items: [{ ...read.items[1], favourite: true }],
      removed: [],
    }),
  );

  expect(getLibrary().byId.get('b')!.favourite).toBe(false);
  expect(getLibrary().version).toBe(5);
});

test('a screen that reads the folders or one item does not render again for another change', async () => {
  await loadLibrary();
  let folderRenders = 0;
  let cRenders = 0;
  renderHook(() => {
    folderRenders += 1;
    return useLibraryFolders();
  });
  renderHook(() => {
    cRenders += 1;
    return useLibraryById().get('c');
  });

  await act(async () => {
    await setFavourite('a', true);
  });

  expect(folderRenders).toBe(1);
  expect(cRenders).toBe(2);

  await act(async () => {
    await library.addToFolder('trips', ['b']);
  });

  expect(folderRenders).toBe(2);
});
