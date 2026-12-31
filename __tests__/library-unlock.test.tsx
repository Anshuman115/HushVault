import React from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  act,
  fireEvent,
  renderAsync,
  screen,
} from '@testing-library/react-native';
import App from '../App';
import { getLibrary } from '../src/platform/libraryStore';
import * as library from './support/fakeLocalLibrary';
import { resetLibrary, seedItem } from './support/fakeLocalLibrary';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/domain/vaultSession', () => ({
  biometricUnlockIsAvailable: jest.fn().mockResolvedValue(false),
  unlockVaultSession: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/screens/MediaDetailScreen', () => ({}));
jest.mock('../src/screens/SettingsScreen', () => ({}));
jest.mock('../src/screens/RecoveryKeyScreen', () => ({}));
jest.mock('../src/screens/VaultScreen', () => ({}));
jest.mock('../src/screens/HomeScreen', () => {
  const { Text } = require('react-native');
  return { HomeScreen: () => <Text>home</Text> };
});
jest.mock('../src/screens/LockedScreen', () => {
  const { Text } = require('react-native');
  return {
    LockedScreen: ({ onUnlock }: { onUnlock: (p: string) => void }) => (
      <Text onPress={() => onUnlock('pw')}>locked</Text>
    ),
  };
});
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => false,
}));

const listeners = new Set<(state: AppStateStatus) => void>();

beforeEach(() => {
  resetLibrary();
  seedItem({ id: 'a', name: 'a.jpg' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as never;
  });
});

afterEach(() => jest.restoreAllMocks());

async function unlock() {
  await act(async () => {
    fireEvent.press(screen.getByText('locked'));
  });
}

test('the library is read once when the vault first unlocks', async () => {
  const list = jest.spyOn(library, 'listLibrary');
  await renderAsync(<App />);
  expect(list).not.toHaveBeenCalled();
  expect(getLibrary().loaded).toBe(false);

  await unlock();

  expect(list).toHaveBeenCalledTimes(1);
  expect(getLibrary().items.map(item => item.id)).toEqual(['a']);
});

test('locking and unlocking again keeps the library and reads nothing', async () => {
  await renderAsync(<App />);
  await unlock();
  const list = jest.spyOn(library, 'listLibrary');

  await act(async () => listeners.forEach(listener => listener('background')));
  await act(async () => listeners.forEach(listener => listener('active')));
  await unlock();

  expect(list).not.toHaveBeenCalled();
  expect(getLibrary().items.map(item => item.id)).toEqual(['a']);
});
