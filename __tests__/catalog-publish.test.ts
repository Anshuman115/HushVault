import { AppState, AppStateStatus, NativeModules } from 'react-native';
import { catalogPublishes, resetCloud } from './support/fakeCloudVault';

jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);

const listeners = new Set<(state: AppStateStatus) => void>();
jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
  const listener = handler as (state: AppStateStatus) => void;
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) } as never;
});

NativeModules.LocalLibrary = {
  setFavourite: jest.fn().mockResolvedValue(undefined),
  rotateItem: jest.fn().mockResolvedValue(undefined),
  renameItem: jest.fn().mockResolvedValue(undefined),
  createFolder: jest.fn().mockResolvedValue({
    id: 'folders',
    name: 'f',
    itemIds: [],
    coverId: null,
  }),
  renameFolder: jest.fn().mockResolvedValue(undefined),
  deleteFolder: jest.fn().mockResolvedValue(undefined),
  addToFolder: jest.fn().mockResolvedValue(undefined),
  removeFromFolder: jest.fn().mockResolvedValue(undefined),
  moveToFolder: jest.fn().mockResolvedValue(undefined),
  setFolderOrder: jest.fn().mockResolvedValue(undefined),
  setOrder: jest.fn().mockResolvedValue(undefined),
  setFolderCover: jest.fn().mockResolvedValue(undefined),
} as never;
const library =
  require('../src/platform/localLibrary') as typeof import('../src/platform/localLibrary');

function emit(state: AppStateStatus) {
  listeners.forEach(listener => listener(state));
}

beforeEach(() => {
  jest.useFakeTimers();
  resetCloud();
});

afterEach(() => {
  library.flushCatalogPublish();
  jest.useRealTimers();
});

test('ten quick favourites lead to one publish about three seconds after the last', async () => {
  for (let i = 0; i < 5; i += 1) await library.setFavourite(`item-${i}`, true);
  jest.advanceTimersByTime(2000);
  for (let i = 5; i < 10; i += 1) await library.setFavourite(`item-${i}`, true);

  jest.advanceTimersByTime(2999);
  expect(catalogPublishes()).toBe(0);
  jest.advanceTimersByTime(1);
  expect(catalogPublishes()).toBe(1);
});

test('going to the background right after an edit publishes it at once', async () => {
  await library.setFavourite('one', true);
  expect(catalogPublishes()).toBe(0);

  emit('background');

  expect(catalogPublishes()).toBe(1);
  jest.advanceTimersByTime(3000);
  expect(catalogPublishes()).toBe(1);
});

test('nothing is published when nothing changed', async () => {
  jest.advanceTimersByTime(10000);
  emit('background');
  library.flushCatalogPublish();

  expect(catalogPublishes()).toBe(0);
});

test('a failed edit is not published', async () => {
  const native = NativeModules.LocalLibrary as unknown as {
    setFavourite: jest.Mock;
  };
  native.setFavourite.mockRejectedValueOnce(new Error('Unknown item'));
  await expect(library.setFavourite('gone', true)).rejects.toThrow(
    'Unknown item',
  );

  jest.advanceTimersByTime(3000);
  emit('background');
  expect(catalogPublishes()).toBe(0);
});

test('a custom gallery order is published like any other catalog edit', async () => {
  await library.setLibraryOrder(['b', 'a']);

  jest.advanceTimersByTime(3000);
  expect(catalogPublishes()).toBe(1);
});
