import React from 'react';
import { BackHandler, Image } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import type { GalleryScope } from '../src/domain/galleryView';
import { HomeScreen } from '../src/screens/HomeScreen';
import { VaultScreen } from '../src/screens/VaultScreen';
import { ToastProvider } from '../src/components/Toast';
import { loadLibrary } from '../src/platform/libraryStore';
import { loadPreferences } from '../src/platform/preferences';
import { pickMedia } from '../src/platform/mediaPicker';
import * as cloud from './support/fakeCloudVault';
import * as fakeLibrary from './support/fakeLocalLibrary';
import {
  addSource,
  listLibrary,
  resetLibrary,
  seedFolder,
  seedItem,
  setFavourite,
  setFolderCover,
} from './support/fakeLocalLibrary';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
let mockPreferencesFile: string | null = null;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => mockPreferencesFile !== null,
  readFile: async () => mockPreferencesFile,
  writeFile: async (_path: string, contents: string) => {
    mockPreferencesFile = contents;
  },
}));

const navigation = {
  isFocused: () => true,
  addListener: () => () => undefined,
} as never;

beforeEach(() => {
  mockPreferencesFile = null;
  resetLibrary();
  cloud.resetCloud();
  jest.mocked(pickMedia).mockReset();
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
  seedItem({ id: 'p1', name: 'p1.jpg', takenAt: '2024-01-03T00:00:00Z' });
  seedItem({ id: 'p2', name: 'p2.jpg', takenAt: '2024-01-02T00:00:00Z' });
  seedItem({
    id: 'v1',
    name: 'v1.mp4',
    kind: 'video',
    takenAt: '2024-01-01T00:00:00Z',
  });
  seedFolder('trips', 'Trips', ['p1', 'v1']);
  seedFolder('empty', 'Empty');
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

function wrap(screenElement: React.ReactElement) {
  return (
    <NavigationContext.Provider value={navigation}>
      <ToastProvider>{screenElement}</ToastProvider>
    </NavigationContext.Provider>
  );
}

async function renderHome(onOpen = jest.fn()) {
  await act(async () => {
    await loadLibrary();
  });
  const { unmount } = render(
    wrap(
      <HomeScreen
        onSearch={jest.fn()}
        onSettings={jest.fn()}
        onOpen={onOpen}
      />,
    ),
  );
  await settle();
  return { onOpen, unmount };
}

const onBack = jest.fn();
const ALL: GalleryScope = { kind: 'all' };
const FAVOURITES: GalleryScope = { kind: 'favourites' };
const inFolder = (id: string): GalleryScope => ({ kind: 'folder', id });

async function renderGallery(scope: GalleryScope) {
  const onOpen = jest.fn();
  await act(async () => {
    await Promise.all([loadPreferences(), loadLibrary()]);
  });
  const view = render(
    wrap(<VaultScreen scope={scope} onBack={onBack} onOpen={onOpen} />),
  );
  await settle();
  return { ...view, onOpen };
}

async function press(label: string | RegExp) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
  await settle();
}

async function pressText(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
  await settle();
}

async function pickOption(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByRole('radio', { name: label }));
  });
}

async function typeName(name: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText('Folder name'), name);
  });
}

async function longPress(label: string) {
  await act(async () => {
    fireEvent(screen.getByLabelText(label), 'longPress');
  });
}

function tiles() {
  return screen
    .queryAllByLabelText(/^(Photo|Video): /)
    .map(tile => tile.props.accessibilityLabel as string);
}

async function folderItems(id: string) {
  return (await listLibrary()).folders.find(folder => folder.id === id)!
    .itemIds;
}

describe('home', () => {
  test('a library file that cannot be read shows its message and Try again loads it', async () => {
    const message =
      'HushVault could not read its library file. Your photos were not touched.';
    const list = jest
      .spyOn(fakeLibrary, 'listLibrary')
      .mockRejectedValueOnce(new Error(message));
    await renderHome();
    expect(screen.getByText(message)).toBeTruthy();

    await press('Try again');

    expect(
      screen
        .queryAllByLabelText(/, \d+ items?$/)
        .map(tile => tile.props.accessibilityLabel),
    ).toContain('All items, 3 items');
    list.mockRestore();
  });

  test('an empty vault offers Add photos and videos, which imports and opens the gallery', async () => {
    resetLibrary();
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
    jest.mocked(pickMedia).mockResolvedValueOnce(['content://a']);
    const { onOpen } = await renderHome();
    expect(screen.queryByLabelText(/, \d+ items?$/)).toBeNull();

    await press('Add photos and videos');

    expect(pickMedia).toHaveBeenCalledTimes(1);
    expect((await listLibrary()).items).toHaveLength(1);
    expect(onOpen).toHaveBeenCalledWith({ kind: 'all' });
  });

  test('shows All items and Favourites first, then each folder with its item count', async () => {
    await renderHome();

    expect(
      screen
        .queryAllByLabelText(/, \d+ items?$/)
        .map(tile => tile.props.accessibilityLabel),
    ).toEqual([
      'All items, 3 items',
      'Favourites, 0 items',
      'Trips, 2 items',
      'Empty, 0 items',
    ]);
  });

  test('a folder tile shows the newest item of the folder as its cover', async () => {
    await renderHome();

    const cover = (label: string) =>
      within(screen.getByLabelText(label)).UNSAFE_getByType(Image).props.source;
    expect(cover('All items, 3 items')).toEqual({
      uri: 'file:///library/thumbs/p1.jpg',
    });
    expect(cover('Trips, 2 items')).toEqual({
      uri: 'file:///library/thumbs/p1.jpg',
    });
  });

  test('a folder tile shows the chosen cover instead of the newest item', async () => {
    await setFolderCover('trips', 'v1');
    await renderHome();

    expect(
      within(screen.getByLabelText('Trips, 2 items')).UNSAFE_getByType(Image)
        .props.source,
    ).toEqual({ uri: 'file:///library/thumbs/v1.jpg' });
  });

  test('tapping a tile opens All items, Favourites or a folder by its scope', async () => {
    const { onOpen } = await renderHome();

    await press('All items, 3 items');
    await press('Favourites, 0 items');
    await press('Trips, 2 items');

    expect(onOpen.mock.calls).toEqual([
      [ALL],
      [FAVOURITES],
      [inFolder('trips')],
    ]);
  });

  test('the Favourites tile counts the favourite items and shows the newest one as its cover', async () => {
    await setFavourite('p2', true);
    await setFavourite('v1', true);
    await renderHome();

    expect(
      within(screen.getByLabelText('Favourites, 2 items')).UNSAFE_getByType(
        Image,
      ).props.source,
    ).toEqual({ uri: 'file:///library/thumbs/p2.jpg' });
  });

  test('creating a folder adds its tile and a blank name is refused', async () => {
    await renderHome();

    await press('New folder');
    await typeName('   ');
    await pressText('Create');
    expect(screen.getByText('Enter a name')).toBeTruthy();
    expect(screen.queryByLabelText('Pets, 0 items')).toBeNull();

    await typeName(' Pets ');
    await pressText('Create');

    expect(screen.getByLabelText('Pets, 0 items')).toBeTruthy();
    expect(screen.queryByLabelText('Folder name')).toBeNull();
  });
});

function folderTiles() {
  return screen
    .queryAllByLabelText(/, \d+ items?$/)
    .map(tile => tile.props.accessibilityLabel.replace(/, \d+ items?$/, ''));
}

describe('arranging folders', () => {
  beforeEach(() => {
    seedItem({ id: 'old', name: 'old.jpg', takenAt: '2023-01-01T00:00:00Z' });
    seedFolder('animals', 'animals', ['p2', 'v1', 'old']);
  });

  test('Name, Newest and Most items reorder the tiles after All items, Custom is the catalog order', async () => {
    await renderHome();
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'Trips',
      'Empty',
      'animals',
    ]);

    await press('Arrange folders');
    await pickOption('Name');
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'animals',
      'Empty',
      'Trips',
    ]);

    await press('Arrange folders');
    await pickOption('Newest');
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'Trips',
      'animals',
      'Empty',
    ]);

    await press('Arrange folders');
    await pickOption('Most items');
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'animals',
      'Trips',
      'Empty',
    ]);

    await press('Arrange folders');
    await pickOption('Custom');
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'Trips',
      'Empty',
      'animals',
    ]);
  });

  test('the arrangement is remembered after a restart', async () => {
    const first = await renderHome();
    await press('Arrange folders');
    await pickOption('Name');
    first.unmount();

    await renderHome();

    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'animals',
      'Empty',
      'Trips',
    ]);
  });

  test('Done closes the Custom order panel and keeps the order', async () => {
    await renderHome();
    await press('Arrange folders');
    await pickOption('Custom');
    expect(screen.getByText('Custom order')).toBeTruthy();

    await press('Done');

    expect(screen.queryByText('Custom order')).toBeNull();
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'Trips',
      'Empty',
      'animals',
    ]);
  });

  test('Up and Down in Custom order move a folder and the order is kept in the library', async () => {
    const first = await renderHome();
    await press('Arrange folders');
    await pickOption('Custom');

    await press('Move animals earlier');
    await press('Move Trips later');

    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'animals',
      'Trips',
      'Empty',
    ]);
    expect((await listLibrary()).folders.map(folder => folder.id)).toEqual([
      'animals',
      'trips',
      'empty',
    ]);
    first.unmount();

    await renderHome();
    expect(folderTiles()).toEqual([
      'All items',
      'Favourites',
      'animals',
      'Trips',
      'Empty',
    ]);
  });
});

describe('inside a folder', () => {
  test('shows only the items of the folder, under its name', async () => {
    await renderGallery(inFolder('trips'));

    expect(screen.getByText('Trips')).toBeTruthy();
    expect(tiles().sort()).toEqual(['Photo: p1.jpg', 'Video: v1.mp4']);
  });

  test('All items shows every item', async () => {
    await renderGallery(ALL);

    expect(screen.getByText('All items')).toBeTruthy();
    expect(tiles()).toHaveLength(3);
  });

  test('an empty folder says so and importing there adds to the folder only', async () => {
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
    await renderGallery(inFolder('empty'));
    expect(screen.getByText('This folder is empty')).toBeTruthy();

    jest.mocked(pickMedia).mockResolvedValueOnce(['content://a']);
    await press('Add photos, videos and PDFs');

    expect(tiles()).toEqual(['Photo: a.jpg']);
    expect(await folderItems('empty')).toEqual(['imported-1']);
    expect(await folderItems('trips')).toEqual(['p1', 'v1']);
  });

  test('Add to folder from a selection adds the items and ends the selection', async () => {
    await renderGallery(ALL);

    await longPress('Photo: p2.jpg');
    await press('Video: v1.mp4');
    await press('More');
    await pressText('Add to folder');
    expect(screen.getByText('Trips')).toBeTruthy();
    await pressText('Empty');

    expect(await folderItems('empty')).toEqual(['p2', 'v1']);
    expect(screen.getByText('2 items added to Empty')).toBeTruthy();
    expect(screen.queryByText('2 selected')).toBeNull();
  });

  test('New folder in the Add to folder sheet creates the folder and adds the selection', async () => {
    await renderGallery(ALL);

    await longPress('Photo: p2.jpg');
    await press('More');
    await pressText('Add to folder');
    await pressText('New folder');
    await typeName('Pets');
    await pressText('Create');

    const folders = (await listLibrary()).folders;
    expect(folders.map(folder => folder.name)).toEqual([
      'Trips',
      'Empty',
      'Pets',
    ]);
    expect(folders[2].itemIds).toEqual(['p2']);
    expect(screen.getByText('1 item added to Pets')).toBeTruthy();
  });

  test('Remove from folder is offered only inside a folder and keeps the item in the vault', async () => {
    const all = await renderGallery(ALL);
    await longPress('Photo: p1.jpg');
    await press('More');
    expect(screen.getByText('Add to folder')).toBeTruthy();
    expect(screen.queryByText('Remove from folder')).toBeNull();
    all.unmount();

    await renderGallery(inFolder('trips'));
    await longPress('Photo: p1.jpg');
    await press('More');
    await pressText('Remove from folder');

    expect(tiles()).toEqual(['Video: v1.mp4']);
    expect(await folderItems('trips')).toEqual(['v1']);
    expect((await listLibrary()).items).toHaveLength(3);
    expect(screen.getByText('1 item removed from Trips')).toBeTruthy();
  });

  describe('Move to folder and Undo', () => {
    const sorted = async (id: string) => [...(await folderItems(id))].sort();

    test('Move to folder puts the selection in the chosen folder and takes it out of this one in one native call', async () => {
      const moveToFolder = jest.spyOn(fakeLibrary, 'moveToFolder');
      await renderGallery(inFolder('trips'));
      await longPress('Photo: p1.jpg');
      await press('More');
      await pressText('Move to folder');
      await pressText('Empty');

      expect(moveToFolder).toHaveBeenCalledTimes(1);
      expect(await folderItems('trips')).toEqual(['v1']);
      expect(await folderItems('empty')).toEqual(['p1']);
      expect(screen.getByText('1 item moved to Empty')).toBeTruthy();
      expect(tiles()).toEqual(['Video: v1.mp4']);
    });

    test('the sheet does not offer the folder the items are in, and New folder creates then moves', async () => {
      await renderGallery(inFolder('trips'));
      await longPress('Photo: p1.jpg');
      await press('More');
      await pressText('Move to folder');
      expect(screen.queryByText('2 items')).toBeNull();
      await pressText('New folder');
      await typeName('Pets');
      await pressText('Create');

      expect(await folderItems('trips')).toEqual(['v1']);
      expect(await folderItems('folder-1')).toEqual(['p1']);
      expect(screen.getByText('1 item moved to Pets')).toBeTruthy();
    });

    test('Undo after a move restores both folders, keeping items that were already in the target', async () => {
      seedFolder('both', 'Both', ['p1']);
      await renderGallery(inFolder('trips'));
      await longPress('Photo: p1.jpg');
      await press('Video: v1.mp4');
      await press('More');
      await pressText('Move to folder');
      await pressText('Both');
      expect(await folderItems('trips')).toEqual([]);
      expect(await sorted('both')).toEqual(['p1', 'v1']);

      await press('Undo');

      expect(await sorted('trips')).toEqual(['p1', 'v1']);
      expect(await folderItems('both')).toEqual(['p1']);
      expect(screen.getByText('Undone')).toBeTruthy();
      expect(tiles()).toEqual(['Photo: p1.jpg', 'Video: v1.mp4']);
    });

    test('Undo after Add to folder removes only the items that were not already in the folder', async () => {
      await renderGallery(ALL);
      await longPress('Photo: p1.jpg');
      await press('Photo: p2.jpg');
      await press('More');
      await pressText('Add to folder');
      await pressText('Trips');
      expect(await sorted('trips')).toEqual(['p1', 'p2', 'v1']);

      await press('Undo');

      expect(await folderItems('trips')).toEqual(['p1', 'v1']);
      expect(screen.getByText('Undone')).toBeTruthy();
    });

    test('Undo after Remove from folder puts the items back', async () => {
      await renderGallery(inFolder('trips'));
      await longPress('Photo: p1.jpg');
      await press('More');
      await pressText('Remove from folder');
      expect(tiles()).toEqual(['Video: v1.mp4']);

      await press('Undo');

      expect(await sorted('trips')).toEqual(['p1', 'v1']);
      expect(tiles()).toEqual(['Photo: p1.jpg', 'Video: v1.mp4']);
    });

    test('Undo is gone once the toast has expired', async () => {
      jest.useFakeTimers();
      await renderGallery(inFolder('trips'));
      await longPress('Photo: p1.jpg');
      await press('More');
      await pressText('Remove from folder');
      expect(screen.getByLabelText('Undo')).toBeTruthy();

      act(() => jest.advanceTimersByTime(5100));

      expect(screen.queryByLabelText('Undo')).toBeNull();
      expect(await folderItems('trips')).toEqual(['v1']);
      jest.useRealTimers();
    });
  });

  test('Delete folder is offered only while the folder is empty', async () => {
    const full = await renderGallery(inFolder('trips'));
    await press('Folder options');
    expect(screen.getByText('Rename folder')).toBeTruthy();
    expect(screen.queryByText('Delete folder')).toBeNull();
    full.unmount();

    await renderGallery(inFolder('empty'));
    await press('Folder options');
    await pressText('Delete folder');
    await pressText('Delete');

    expect((await listLibrary()).folders.map(folder => folder.id)).toEqual([
      'trips',
    ]);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('renaming a folder changes its title', async () => {
    await renderGallery(inFolder('trips'));

    await press('Folder options');
    await pressText('Rename folder');
    await typeName('Holidays');
    await pressText('Save');

    expect(screen.getByText('Holidays')).toBeTruthy();
    expect(screen.queryByText('Trips')).toBeNull();
  });
});

describe('favourites', () => {
  beforeEach(async () => {
    await setFavourite('p2', true);
    await setFavourite('v1', true);
  });

  test('lists only the favourite items under its own title', async () => {
    await renderGallery(FAVOURITES);

    expect(screen.getByText('Favourites')).toBeTruthy();
    expect(tiles().sort()).toEqual(['Photo: p2.jpg', 'Video: v1.mp4']);
  });

  test('says so when nothing is a favourite', async () => {
    await setFavourite('p2', false);
    await setFavourite('v1', false);

    await renderGallery(FAVOURITES);

    expect(screen.getByText('No favourites yet')).toBeTruthy();
    expect(screen.queryByText('Add photos, videos and PDFs')).toBeNull();
  });

  test('is not a folder: no import, no Folder options, no Remove from folder', async () => {
    await renderGallery(FAVOURITES);

    expect(screen.queryByLabelText('Add media')).toBeNull();
    expect(screen.queryByLabelText('Folder options')).toBeNull();
    await longPress('Photo: p2.jpg');
    await press('More');
    expect(screen.getByText('Add to folder')).toBeTruthy();
    expect(screen.queryByText('Move to folder')).toBeNull();
    expect(screen.queryByText('Remove from folder')).toBeNull();
  });

  test('is not listed in the Add to folder sheet but its items can join a real folder', async () => {
    await renderGallery(FAVOURITES);

    await longPress('Photo: p2.jpg');
    await press('More');
    await pressText('Add to folder');
    expect(screen.queryByText('Favourites')).toBeNull();
    await pressText('Empty');

    expect(await folderItems('empty')).toEqual(['p2']);
  });

  test('keeps its own filters, apart from All items and the folders', async () => {
    const favourites = await renderGallery(FAVOURITES);
    await pickOption('Videos');
    expect(tiles()).toEqual(['Video: v1.mp4']);
    favourites.unmount();

    const all = await renderGallery(ALL);
    expect(tiles()).toHaveLength(3);
    all.unmount();

    await renderGallery(FAVOURITES);
    expect(tiles()).toEqual(['Video: v1.mp4']);
  });
});

describe('filters', () => {
  beforeEach(() => {
    seedItem({
      id: 'u1',
      name: 'u1.jpg',
      takenAt: '2024-01-04T00:00:00Z',
      state: 'uploaded',
      spaceLabel: 'me',
      spaceConnected: true,
    });
    seedItem({
      id: 'c1',
      name: 'c1.jpg',
      takenAt: '2024-01-05T00:00:00Z',
      state: 'cloudOnly',
      spaceLabel: 'me',
      spaceConnected: true,
    });
  });

  async function chooseState(label: string) {
    await press('Filter by state');
    await pickOption(label);
  }

  test('the State filter shows Phone only, Phone and cloud or Cloud only items', async () => {
    await renderGallery(ALL);

    await chooseState('Cloud only');
    expect(tiles()).toEqual(['Photo: c1.jpg']);
    await chooseState('Phone and cloud');
    expect(tiles()).toEqual(['Photo: u1.jpg']);
    await chooseState('Phone only');
    expect(tiles().sort()).toEqual([
      'Photo: p1.jpg',
      'Photo: p2.jpg',
      'Video: v1.mp4',
    ]);
    await chooseState('Any');
    expect(tiles()).toHaveLength(5);
  });

  test('State combines with Type and a filter with no match says so', async () => {
    await renderGallery(ALL);

    await chooseState('Phone only');
    await pickOption('Videos');
    expect(tiles()).toEqual(['Video: v1.mp4']);
    await chooseState('Cloud only');
    expect(screen.getByText('No items match')).toBeTruthy();
  });

  test('each folder and All items remember their own filters', async () => {
    const trips = await renderGallery(inFolder('trips'));
    await pickOption('Videos');
    await chooseState('Phone only');
    await press('Arrange');
    await pressText('Name Z to A');
    trips.unmount();

    const all = await renderGallery(ALL);
    expect(tiles()).toHaveLength(5);
    await chooseState('Cloud only');
    all.unmount();

    const again = await renderGallery(inFolder('trips'));
    expect(tiles()).toEqual(['Video: v1.mp4']);
    expect(
      screen.getByRole('radio', { name: 'Videos' }).props.accessibilityState
        .checked,
    ).toBe(true);
    again.unmount();

    const empty = await renderGallery(inFolder('empty'));
    expect(
      screen.getByRole('radio', { name: 'All' }).props.accessibilityState
        .checked,
    ).toBe(true);
    empty.unmount();

    await renderGallery(ALL);
    expect(tiles()).toEqual(['Photo: c1.jpg']);
  });
});
