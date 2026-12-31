import React from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  act,
  fireEvent,
  renderAsync,
  screen,
} from '@testing-library/react-native';
import App from '../App';
import {
  addMediaStoreOriginal,
  addSource,
  deleteRequestsMade,
  listLibrary,
  refuseMediaLocation,
  resetLibrary,
  shareUris,
} from './support/fakeLocalLibrary';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
jest.mock('../src/domain/vaultSession', () => ({
  biometricUnlockIsAvailable: jest.fn().mockResolvedValue(false),
  unlockVaultSession: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/screens/MediaDetailScreen', () => ({}));
jest.mock('../src/screens/SettingsScreen', () => ({}));
jest.mock('../src/screens/RecoveryKeyScreen', () => ({}));
jest.mock('../src/screens/VaultScreen', () => {
  const { Text } = require('react-native');
  return {
    VaultScreen: ({ scope }: { scope: { kind: string } }) => (
      <Text>{`gallery: ${scope.kind}`}</Text>
    ),
  };
});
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

beforeEach(() => {
  resetLibrary();
  addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
  addSource('content://b', { name: 'b.mp4', kind: 'video', digest: 'db' });
});

async function itemNames() {
  return (await listLibrary()).items.map(item => item.name);
}

async function unlock() {
  await act(async () => {
    fireEvent.press(screen.getByText('locked'));
  });
}

test('items shared while the vault is locked are imported once, after unlock', async () => {
  shareUris(['content://a']);
  await renderAsync(<App />);
  shareUris(['content://b']);

  expect(screen.getByText('locked')).toBeTruthy();
  expect(await itemNames()).toEqual([]);

  await unlock();

  expect(await itemNames()).toEqual(['a.jpg', 'b.mp4']);
  expect(screen.getByText('2 added')).toBeTruthy();
  expect(screen.getByText('gallery: all')).toBeTruthy();
});

test('a vault that is never unlocked imports nothing', async () => {
  shareUris(['content://a', 'content://b']);
  await renderAsync(<App />);

  expect(screen.getByText('locked')).toBeTruthy();
  expect(await itemNames()).toEqual([]);
});

test('items shared while the vault is unlocked are imported at once and skipped duplicates are reported', async () => {
  addSource('content://a-copy', {
    name: 'copy.jpg',
    kind: 'photo',
    digest: 'da',
  });
  await renderAsync(<App />);
  await unlock();
  expect(screen.queryByText(/added/)).toBeNull();

  await act(async () => {
    shareUris(['content://a']);
  });
  expect(await itemNames()).toEqual(['a.jpg']);
  expect(screen.getByText('1 added')).toBeTruthy();

  await act(async () => {
    shareUris(['content://a-copy']);
  });
  expect(await itemNames()).toEqual(['a.jpg']);
  expect(screen.getByText('0 added, 1 skipped')).toBeTruthy();
});

test('shares in a row leave one All items gallery above Home', async () => {
  await renderAsync(<App />);
  await unlock();

  await act(async () => {
    shareUris(['content://a']);
  });
  await act(async () => {
    shareUris(['content://b']);
  });

  const hidden = { includeHiddenElements: true };
  expect(screen.getAllByText('gallery: all', hidden)).toHaveLength(1);
  expect(screen.getAllByText('home', hidden)).toHaveLength(1);
});

test('a share offers to delete the originals and Delete makes one request', async () => {
  addMediaStoreOriginal('content://a');
  addMediaStoreOriginal('content://b');
  await renderAsync(<App />);
  await unlock();
  await act(async () => {
    shareUris(['content://a', 'content://unreadable', 'content://b']);
  });

  expect(screen.getByText('Delete 2 originals from your phone?')).toBeTruthy();
  expect(deleteRequestsMade()).toEqual([]);

  await act(async () => {
    fireEvent.press(screen.getByText('Delete'));
  });

  expect(deleteRequestsMade()).toEqual([['content://a', 'content://b']]);
  expect(screen.getByText('2 originals deleted')).toBeTruthy();
});

test('without the location permission the offer says the copies have no location', async () => {
  await renderAsync(<App />);
  await unlock();
  await act(async () => {
    shareUris(['content://a']);
  });
  expect(screen.queryByText(/without the location/)).toBeNull();
  await act(async () => {
    fireEvent.press(screen.getByText('Keep'));
  });

  refuseMediaLocation();
  await act(async () => {
    shareUris(['content://b']);
  });
  expect(screen.getByText(/without the location/)).toBeTruthy();
});

test('the offer waits behind the lock screen and also covers a share made meanwhile', async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as never;
  });
  await renderAsync(<App />);
  await unlock();
  await act(async () => {
    shareUris(['content://a']);
  });
  expect(screen.getByText('Delete 1 original from your phone?')).toBeTruthy();

  await act(async () => listeners.forEach(listener => listener('background')));
  expect(screen.queryByText(/^Delete/)).toBeNull();
  await act(async () => {
    shareUris(['content://b']);
  });

  await act(async () => listeners.forEach(listener => listener('active')));
  await unlock();
  expect(screen.getByText('Delete 2 originals from your phone?')).toBeTruthy();
  jest.restoreAllMocks();
});

test('items shared while the lock screen covers the open vault wait for unlock', async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as never;
  });
  await renderAsync(<App />);
  await unlock();

  await act(async () => listeners.forEach(listener => listener('background')));
  await act(async () => {
    shareUris(['content://a']);
  });
  expect(screen.getByText('locked')).toBeTruthy();
  expect(await itemNames()).toEqual([]);

  await act(async () => listeners.forEach(listener => listener('active')));
  await unlock();
  expect(await itemNames()).toEqual(['a.jpg']);
  jest.restoreAllMocks();
});
