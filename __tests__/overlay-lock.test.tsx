import React from 'react';
import {
  AppState,
  AppStateStatus,
  BackHandler,
  Platform,
  Text,
} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { clearCloudSession, setCloudSession } from '../src/platform/cloudVault';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/platform/cloudVault', () => ({
  ...require('./support/fakeCloudVault'),
  setCloudSession: jest.fn().mockResolvedValue(undefined),
  clearCloudSession: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/preferences', () => ({
  loadPreferences: jest.fn().mockResolvedValue({
    lockTimeoutMs: 60000,
    lockWhenLeaving: true,
  }),
  savePreferences: jest.fn(),
}));
jest.mock('../src/domain/vaultSession', () => ({
  biometricUnlockIsAvailable: jest.fn().mockResolvedValue(false),
  unlockVaultSession: jest
    .fn()
    .mockResolvedValue({ vaultKey: new Uint8Array(1), config: {} }),
}));
let mockViewerMounts = 0;
jest.mock('../src/screens/MediaDetailScreen', () => {
  const { Text: T } = require('react-native');
  const { useEffect } = require('react');
  return {
    MediaDetailScreen: ({ route }: { route: { params: { id: string } } }) => {
      useEffect(() => {
        mockViewerMounts += 1;
      }, []);
      return <T>{`viewer ${route.params.id}`}</T>;
    },
  };
});
jest.mock('../src/screens/SettingsScreen', () => {
  const { Text: T } = require('react-native');
  return {
    SettingsScreen: ({ session }: { session: unknown }) => (
      <T>{session ? 'settings with key' : 'settings without key'}</T>
    ),
  };
});
jest.mock('../src/screens/RecoveryKeyScreen', () => ({}));
jest.mock('../src/screens/VaultScreen', () => {
  const { Text: T } = require('react-native');
  return {
    VaultScreen: ({
      onOpen,
    }: {
      onOpen: (id: string, ids: string[]) => void;
    }) => <T onPress={() => onOpen('b', ['a', 'b', 'c'])}>gallery</T>,
  };
});
jest.mock('../src/screens/HomeScreen', () => {
  const { Text: T } = require('react-native');
  return {
    HomeScreen: ({
      onOpen,
      onSettings,
    }: {
      onOpen: (scope: { kind: 'all' }) => void;
      onSettings: () => void;
    }) => (
      <>
        <T onPress={() => onOpen({ kind: 'all' })}>home</T>
        <T onPress={onSettings}>open settings</T>
      </>
    ),
  };
});
jest.mock('../src/screens/LockedScreen', () => {
  const { Text: T } = require('react-native');
  return {
    LockedScreen: ({ onUnlock }: { onUnlock: (p: string) => void }) => (
      <T onPress={() => onUnlock('pw')}>locked</T>
    ),
  };
});

const listeners = new Set<(state: AppStateStatus) => void>();
let mounted: ReactTestRenderer.ReactTestRenderer;

beforeEach(() => {
  mockViewerMounts = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as never;
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => mounted.unmount());
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

function emit(state: AppStateStatus) {
  return ReactTestRenderer.act(async () => {
    listeners.forEach(listener => listener(state));
  });
}

function press(label: string) {
  return ReactTestRenderer.act(async () => {
    mounted.root
      .findAllByType(Text)
      .find(node => node.props.children === label)!
      .props.onPress();
  });
}

function shown() {
  return mounted.root.findAllByType(Text).map(node => node.props.children);
}

async function start() {
  await ReactTestRenderer.act(async () => {
    mounted = ReactTestRenderer.create(<App />);
  });
  await press('locked');
}

async function openViewer() {
  await start();
  await press('home');
  await press('gallery');
  expect(shown()).toContain('viewer b');
}

test('locking in the viewer covers it, and unlocking returns to the same item', async () => {
  await openViewer();

  await emit('background');
  expect(shown()).toEqual(expect.arrayContaining(['viewer b', 'locked']));
  expect(
    mounted.root.findAll(
      node => node.props.importantForAccessibility === 'no-hide-descendants',
    ).length,
  ).toBeGreaterThan(0);

  await emit('active');
  await press('locked');
  expect(shown()).toContain('viewer b');
  expect(shown()).not.toContain('locked');
  expect(mockViewerMounts).toBe(1);
});

test('the vault key and the cloud session are gone while locked and back after unlock', async () => {
  await start();
  await press('open settings');
  expect(shown()).toContain('settings with key');
  expect(setCloudSession).toHaveBeenCalledTimes(1);

  await emit('background');
  expect(shown()).toContain('settings without key');
  expect(clearCloudSession).toHaveBeenCalled();

  await emit('active');
  await press('locked');
  expect(shown()).toContain('settings with key');
  expect(setCloudSession).toHaveBeenCalledTimes(2);
});

test('Back on the lock screen leaves the app instead of closing a hidden screen', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const handlers: Array<() => boolean> = [];
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_, handler) => {
      handlers.push(handler as () => boolean);
      return {
        remove: () => handlers.splice(handlers.indexOf(handler as never), 1),
      } as never;
    });
  const exitApp = jest.spyOn(BackHandler, 'exitApp').mockImplementation();
  await openViewer();

  await emit('background');
  const newest = handlers[handlers.length - 1];
  expect(newest()).toBe(true);
  expect(exitApp).toHaveBeenCalledTimes(1);
  expect(shown()).toContain('viewer b');
});
