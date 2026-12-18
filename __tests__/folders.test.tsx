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
import { HomeScreen } from '../src/screens/HomeScreen';
import { VaultScreen } from '../src/screens/VaultScreen';
import { ToastProvider } from '../src/components/Toast';
import { pickMedia } from '../src/platform/mediaPicker';
import * as cloud from './support/fakeCloudVault';
import {
  addSource,
  listLibrary,
  resetLibrary,
  seedFolder,
  seedItem,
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
  const { unmount } = render(
    wrap(<HomeScreen onSettings={jest.fn()} onOpen={onOpen} />),
  );
  await settle();
  return { onOpen, unmount };
}

const onBack = jest.fn();

async function renderGallery(folderId: string | null) {
  const onOpen = jest.fn();
  const view = render(
    wrap(<VaultScreen folderId={folderId} onBack={onBack} onOpen={onOpen} />),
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
  test('shows All items first, then each folder with its item count', async () => {
    await renderHome();

    expect(
      screen
        .queryAllByLabelText(/, \d+ items?$/)
        .map(tile => tile.props.accessibilityLabel),
    ).toEqual(['All items, 3 items', 'Trips, 2 items', 'Empty, 0 items']);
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

  test('tapping a tile opens All items with a null id and a folder with its id', async () => {
    const { onOpen } = await renderHome();

    await press('All items, 3 items');
    await press('Trips, 2 items');

    expect(onOpen.mock.calls).toEqual([[null], ['trips']]);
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
    expect(folderTiles()).toEqual(['All items', 'Trips', 'Empty', 'animals']);

    await press('Arrange folders');
    await pickOption('Name');
    expect(folderTiles()).toEqual(['All items', 'animals', 'Empty', 'Trips']);

    await press('Arrange folders');
    await pickOption('Newest');
    expect(folderTiles()).toEqual(['All items', 'Trips', 'animals', 'Empty']);

    await press('Arrange folders');
    await pickOption('Most items');
    expect(folderTiles()).toEqual(['All items', 'animals', 'Trips', 'Empty']);

    await press('Arrange folders');
    await pickOption('Custom');
    expect(folderTiles()).toEqual(['All items', 'Trips', 'Empty', 'animals']);
  });

  test('the arrangement is remembered after a restart', async () => {
    const first = await renderHome();
    await press('Arrange folders');
    await pickOption('Name');
    first.unmount();

    await renderHome();

    expect(folderTiles()).toEqual(['All items', 'animals', 'Empty', 'Trips']);
  });

  test('Done closes the Custom order panel and keeps the order', async () => {
    await renderHome();
    await press('Arrange folders');
    await pickOption('Custom');
    expect(screen.getByText('Custom order')).toBeTruthy();

    await press('Done');

    expect(screen.queryByText('Custom order')).toBeNull();
    expect(folderTiles()).toEqual(['All items', 'Trips', 'Empty', 'animals']);
  });

  test('Up and Down in Custom order move a folder and the order is kept in the library', async () => {
    const first = await renderHome();
    await press('Arrange folders');
    await pickOption('Custom');

    await press('Move animals earlier');
    await press('Move Trips later');

    expect(folderTiles()).toEqual(['All items', 'animals', 'Trips', 'Empty']);
    expect((await listLibrary()).folders.map(folder => folder.id)).toEqual([
      'animals',
      'trips',
      'empty',
    ]);
    first.unmount();

    await renderHome();
    expect(folderTiles()).toEqual(['All items', 'animals', 'Trips', 'Empty']);
  });
});

describe('inside a folder', () => {
  test('shows only the items of the folder, under its name', async () => {
    await renderGallery('trips');

    expect(screen.getByText('Trips')).toBeTruthy();
    expect(tiles().sort()).toEqual(['Photo: p1.jpg', 'Video: v1.mp4']);
  });

  test('All items shows every item', async () => {
    await renderGallery(null);

    expect(screen.getByText('All items')).toBeTruthy();
    expect(tiles()).toHaveLength(3);
  });

  test('an empty folder says so and importing there adds to the folder only', async () => {
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
    await renderGallery('empty');
    expect(screen.getByText('This folder is empty')).toBeTruthy();

    jest.mocked(pickMedia).mockResolvedValueOnce(['content://a']);
    await press('Add photos and videos');

    expect(tiles()).toEqual(['Photo: a.jpg']);
    expect(await folderItems('empty')).toEqual(['imported-1']);
    expect(await folderItems('trips')).toEqual(['p1', 'v1']);
  });

  test('Add to folder from a selection adds the items and ends the selection', async () => {
    await renderGallery(null);

    await longPress('Photo: p2.jpg');
    await press('Video: v1.mp4');
    await press('Add to folder');
    expect(screen.getByText('Trips')).toBeTruthy();
    await pressText('Empty');

    expect(await folderItems('empty')).toEqual(['p2', 'v1']);
    expect(screen.getByText('2 items added to Empty')).toBeTruthy();
    expect(screen.queryByText('2 selected')).toBeNull();
  });

  test('New folder in the Add to folder sheet creates the folder and adds the selection', async () => {
    await renderGallery(null);

    await longPress('Photo: p2.jpg');
    await press('Add to folder');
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
    const all = await renderGallery(null);
    await longPress('Photo: p1.jpg');
    expect(screen.queryByLabelText('Remove from folder')).toBeNull();
    all.unmount();

    await renderGallery('trips');
    await longPress('Photo: p1.jpg');
    await press('Remove from folder');

    expect(tiles()).toEqual(['Video: v1.mp4']);
    expect(await folderItems('trips')).toEqual(['v1']);
    expect((await listLibrary()).items).toHaveLength(3);
    expect(screen.getByText('1 item removed from Trips')).toBeTruthy();
  });

  test('Delete folder is offered only while the folder is empty', async () => {
    const full = await renderGallery('trips');
    await press('Folder options');
    expect(screen.getByText('Rename folder')).toBeTruthy();
    expect(screen.queryByText('Delete folder')).toBeNull();
    full.unmount();

    await renderGallery('empty');
    await press('Folder options');
    await pressText('Delete folder');
    await pressText('Delete');

    expect((await listLibrary()).folders.map(folder => folder.id)).toEqual([
      'trips',
    ]);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('renaming a folder changes its title', async () => {
    await renderGallery('trips');

    await press('Folder options');
    await pressText('Rename folder');
    await typeName('Holidays');
    await pressText('Save');

    expect(screen.getByText('Holidays')).toBeTruthy();
    expect(screen.queryByText('Trips')).toBeNull();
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

  test('the State filter shows On phone, Uploaded or Cloud only items', async () => {
    await renderGallery(null);

    await chooseState('Cloud only');
    expect(tiles()).toEqual(['Photo: c1.jpg']);
    await chooseState('Uploaded');
    expect(tiles()).toEqual(['Photo: u1.jpg']);
    await chooseState('On phone');
    expect(tiles().sort()).toEqual([
      'Photo: p1.jpg',
      'Photo: p2.jpg',
      'Video: v1.mp4',
    ]);
    await chooseState('Any');
    expect(tiles()).toHaveLength(5);
  });

  test('State combines with Type and a filter with no match says so', async () => {
    await renderGallery(null);

    await chooseState('On phone');
    await pickOption('Videos');
    expect(tiles()).toEqual(['Video: v1.mp4']);
    await chooseState('Cloud only');
    expect(screen.getByText('No items match')).toBeTruthy();
  });

  test('each folder and All items remember their own filters', async () => {
    const trips = await renderGallery('trips');
    await pickOption('Videos');
    await chooseState('On phone');
    await press('Arrange');
    await pressText('Name Z to A');
    trips.unmount();

    const all = await renderGallery(null);
    expect(tiles()).toHaveLength(5);
    await chooseState('Cloud only');
    all.unmount();

    const again = await renderGallery('trips');
    expect(tiles()).toEqual(['Video: v1.mp4']);
    expect(
      screen.getByRole('radio', { name: 'Videos' }).props.accessibilityState
        .checked,
    ).toBe(true);
    again.unmount();

    const empty = await renderGallery('empty');
    expect(
      screen.getByRole('radio', { name: 'All' }).props.accessibilityState
        .checked,
    ).toBe(true);
    empty.unmount();

    await renderGallery(null);
    expect(tiles()).toEqual(['Photo: c1.jpg']);
  });
});
