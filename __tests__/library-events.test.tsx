import React from 'react';
import { BackHandler } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { HomeScreen } from '../src/screens/HomeScreen';
import { SearchScreen } from '../src/screens/SearchScreen';
import { VaultScreen } from '../src/screens/VaultScreen';
import { ToastProvider } from '../src/components/Toast';
import { loadLibrary } from '../src/platform/libraryStore';
import * as cloud from './support/fakeCloudVault';
import * as library from './support/fakeLocalLibrary';
import {
  addSource,
  emitLibraryChanges,
  resetLibrary,
  seedItem,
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
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => false,
}));

let focusListeners: Array<() => void> = [];
const navigation = {
  isFocused: () => true,
  addListener: (_event: string, listener: () => void) => {
    focusListeners.push(listener);
    return () => {
      focusListeners = focusListeners.filter(item => item !== listener);
    };
  },
} as never;

beforeEach(() => {
  jest.useFakeTimers();
  focusListeners = [];
  resetLibrary();
  cloud.resetCloud();
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
  seedItem({ id: 'a', name: 'a.jpg', takenAt: '2024-01-03T00:00:00Z' });
  seedItem({ id: 'b', name: 'b.jpg', takenAt: '2024-01-02T00:00:00Z' });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

// The screens as a stack keeps them: Home below, a gallery above it, and Search.
async function renderStack() {
  await act(async () => {
    await loadLibrary();
  });
  render(
    <NavigationContext.Provider value={navigation}>
      <ToastProvider>
        <HomeScreen
          onSearch={jest.fn()}
          onSettings={jest.fn()}
          onOpen={jest.fn()}
        />
        <VaultScreen
          scope={{ kind: 'all' }}
          onBack={jest.fn()}
          onOpen={jest.fn()}
        />
        <SearchScreen
          onBack={jest.fn()}
          onOpenFolder={jest.fn()}
          onOpenItem={jest.fn()}
        />
      </ToastProvider>
    </NavigationContext.Provider>,
  );
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    jest.runOnlyPendingTimers();
  });
}

const tileLabels = () =>
  screen
    .queryAllByLabelText(/^Photo: /, { includeHiddenElements: true })
    .map(tile => tile.props.accessibilityLabel as string);

const homeTiles = () =>
  screen
    .queryAllByLabelText(/, \d+ items?$/)
    .map(tile => tile.props.accessibilityLabel as string);

test('an item added in one place shows on Home, in the gallery and in Search at once', async () => {
  await renderStack();
  expect(homeTiles()).toContain('All items, 2 items');

  addSource('content://c', { name: 'Sunset.jpg', kind: 'photo', digest: 'dc' });
  await act(async () => {
    await library.importMedia(['content://c']);
  });

  expect(homeTiles()).toContain('All items, 3 items');
  expect(tileLabels()).toContain('Photo: Sunset.jpg');
  fireEvent.changeText(
    screen.getByLabelText('Search folders and items'),
    'sunset',
  );
  expect(
    tileLabels().filter(label => label === 'Photo: Sunset.jpg'),
  ).toHaveLength(2);
});

test('a rename, a favourite and a new folder show on every screen without reloading', async () => {
  await renderStack();

  await act(async () => {
    await library.renameItem('b', 'Beach.jpg');
    await library.setFavourite('a', true);
    await library.createFolder('Trips');
  });

  expect(tileLabels()).toContain('Photo: Beach.jpg');
  expect(tileLabels()).not.toContain('Photo: b.jpg');
  expect(homeTiles()).toEqual([
    'All items, 2 items',
    'Favourites, 1 item',
    'Trips, 0 items',
  ]);
});

test('an item the native side changed shows when its change is announced', async () => {
  await renderStack();

  seedItem({ id: 'c', name: 'c.jpg' });
  expect(tileLabels()).not.toContain('Photo: c.jpg');
  act(() => emitLibraryChanges());

  expect(tileLabels()).toContain('Photo: c.jpg');
});

test('an upload that finishes turns its items Uploaded on every screen', async () => {
  cloud.seedSpace({ label: 'me@example.com' });
  await renderStack();

  await act(async () => {
    await cloud.startUpload(['a'], null);
  });
  cloud.finishUploads();

  expect(
    screen.queryAllByLabelText('On this phone', {
      includeHiddenElements: true,
    }),
  ).toHaveLength(1);
});

test('coming back to a screen does not read the library again', async () => {
  const list = jest.spyOn(library, 'listLibrary');
  await renderStack();

  await act(async () => {
    focusListeners.slice().forEach(listener => listener());
  });

  expect(list).toHaveBeenCalledTimes(1);
});
