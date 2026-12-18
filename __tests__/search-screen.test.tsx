import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { SearchScreen } from '../src/screens/SearchScreen';
import { loadLibrary } from '../src/platform/libraryStore';
import {
  renameItem,
  resetLibrary,
  seedFolder,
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

const navigation = {
  isFocused: () => true,
  addListener: () => () => undefined,
} as never;

beforeEach(() => {
  resetLibrary();
  seedItem({ id: 'p1', name: 'Beach.jpg', takenAt: '2024-01-01T00:00:00Z' });
  seedItem({ id: 'p2', name: 'beach 2.jpg', takenAt: '2024-02-01T00:00:00Z' });
  seedItem({ id: 'p3', name: 'Cat.jpg' });
  seedFolder('trips', 'Beach trips', ['p1']);
});

async function renderSearch() {
  const handlers = {
    onBack: jest.fn(),
    onOpenFolder: jest.fn(),
    onOpenItem: jest.fn(),
  };
  await act(async () => {
    await loadLibrary();
  });
  render(
    <NavigationContext.Provider value={navigation}>
      <SearchScreen {...handlers} />
    </NavigationContext.Provider>,
  );
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
  return handlers;
}

const type = (text: string) =>
  fireEvent.changeText(screen.getByLabelText('Search folders and items'), text);

it('shows nothing for an empty query and No matches for a miss', async () => {
  await renderSearch();
  expect(screen.queryByText('Folders')).toBeNull();
  expect(screen.queryByText('No matches')).toBeNull();
  type('zzz');
  expect(screen.getByText('No matches')).toBeTruthy();
});

it('lists matching folders then items and opens the viewer over the results', async () => {
  const { onOpenItem } = await renderSearch();
  type('BEACH');
  expect(screen.getByText('Beach trips')).toBeTruthy();
  expect(screen.getByText('1 item')).toBeTruthy();
  expect(screen.queryByLabelText('Photo: Cat.jpg')).toBeNull();
  fireEvent.press(screen.getByLabelText('Photo: Beach.jpg'));
  expect(onOpenItem).toHaveBeenCalledWith('p1', ['p2', 'p1']);
});

it('opens a folder gallery', async () => {
  const { onOpenFolder } = await renderSearch();
  type('trips');
  fireEvent.press(screen.getByText('Beach trips'));
  expect(onOpenFolder).toHaveBeenCalledWith({ kind: 'folder', id: 'trips' });
});

it('finds an item by its new name', async () => {
  await renameItem('p3', 'Sunset.jpg');
  await renderSearch();
  type('sunset');
  expect(screen.getByLabelText('Photo: Sunset.jpg')).toBeTruthy();
});
