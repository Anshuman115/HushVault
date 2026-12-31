import React from 'react';
import { AppState, AppStateStatus, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { withSystemDialog } from '../src/platform/systemDialog';
import { loadPreferences } from '../src/platform/preferences';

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
jest.mock('../src/platform/preferences', () => ({
  loadPreferences: jest.fn().mockResolvedValue({
    lockTimeoutMs: 60000,
    lockWhenLeaving: true,
    galleryViews: {},
    themeMode: 'system',
    galleryColumns: 3,
  }),
  savePreferences: jest.fn(),
}));
jest.mock('../src/domain/vaultSession', () => ({
  biometricUnlockIsAvailable: jest.fn().mockResolvedValue(false),
  unlockVaultSession: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/screens/MediaDetailScreen', () => ({}));
jest.mock('../src/screens/SettingsScreen', () => ({}));
jest.mock('../src/screens/RecoveryKeyScreen', () => ({}));
jest.mock('../src/screens/VaultScreen', () => ({}));
jest.mock('../src/screens/HomeScreen', () => {
  const { Text: T } = require('react-native');
  return { HomeScreen: () => <T>vault open</T> };
});
jest.mock('../src/screens/LockedScreen', () => {
  const { Text: T } = require('react-native');
  const { useState } = require('react');
  return {
    LockedScreen: ({
      onUnlock,
    }: {
      onUnlock: (p: string) => Promise<void>;
    }) => {
      const [error, setError] = useState('');
      return (
        <T
          onPress={() =>
            onUnlock('pw').then(
              () => undefined,
              (e: Error) => setError(e.message),
            )
          }
        >
          {error || 'locked'}
        </T>
      );
    },
  };
});

const listeners = new Set<(state: AppStateStatus) => void>();
let mounted: ReactTestRenderer.ReactTestRenderer;

function emit(state: AppStateStatus) {
  listeners.forEach(listener => listener(state));
}

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as never;
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => mounted.unmount());
  jest.restoreAllMocks();
});

function texts(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root.findAllByType(Text).map(node => node.props.children);
}

function pressLocked(renderer: ReactTestRenderer.ReactTestRenderer) {
  return ReactTestRenderer.act(async () => {
    renderer.root
      .findAllByType(Text)
      .find(node => node.props.children === 'locked')!
      .props.onPress();
  });
}

async function renderUnlocked() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = mounted = ReactTestRenderer.create(<App />);
  });
  await pressLocked(renderer);
  expect(texts(renderer)).toContain('vault open');
  return renderer;
}

test('backgrounding while a system dialog is open keeps the vault unlocked', async () => {
  const renderer = await renderUnlocked();
  let finishDialog!: () => void;
  const dialog = withSystemDialog(
    () => new Promise<void>(resolve => (finishDialog = resolve)),
  );

  await ReactTestRenderer.act(async () => emit('background'));
  expect(texts(renderer)).toContain('vault open');

  await ReactTestRenderer.act(async () => {
    emit('active');
    finishDialog();
    await dialog;
  });
  await ReactTestRenderer.act(async () => emit('background'));
  expect(texts(renderer)).toContain('locked');
});

function touch(renderer: ReactTestRenderer.ReactTestRenderer) {
  const [root] = renderer.root.findAll(
    node => node.props.onStartShouldSetResponderCapture,
  );
  expect(root.props.onStartShouldSetResponderCapture()).toBe(false);
}

async function advance(ms: number) {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

test('auto-lock counts from the last touch, not from unlock', async () => {
  jest.useFakeTimers({
    doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
  });
  const renderer = await renderUnlocked();

  await advance(50000);
  touch(renderer);
  await advance(50000);
  expect(texts(renderer)).toContain('vault open');

  await advance(15000);
  expect(texts(renderer)).toContain('locked');
  jest.useRealTimers();
});

test('the Immediately timeout never locks on a timer while the app is in use', async () => {
  jest.useFakeTimers({
    doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
  });
  jest.mocked(loadPreferences).mockResolvedValueOnce({
    lockTimeoutMs: 0,
    lockWhenLeaving: true,
    galleryViews: {},
    themeMode: 'system',
    galleryColumns: 3,
    folderArrangement: 'custom',
    muted: false,
  });
  const renderer = await renderUnlocked();

  await advance(600000);
  expect(texts(renderer)).toContain('vault open');

  await ReactTestRenderer.act(async () => emit('background'));
  expect(texts(renderer)).toContain('locked');
  jest.useRealTimers();
});

test('password unlock succeeds after the vault locked from the background', async () => {
  const renderer = await renderUnlocked();
  await ReactTestRenderer.act(async () => emit('background'));
  expect(texts(renderer)).toContain('locked');

  await ReactTestRenderer.act(async () => emit('active'));
  await pressLocked(renderer);
  expect(texts(renderer)).toContain('vault open');
  expect(texts(renderer)).not.toContain('locked');
});

const LEAVING_OFF = {
  lockTimeoutMs: 60000,
  lockWhenLeaving: false,
  galleryViews: {},
  themeMode: 'system',
  galleryColumns: 3,
  folderArrangement: 'custom',
  muted: false,
} as const;

test('with Lock when leaving off, leaving and returning keeps the vault open', async () => {
  jest.mocked(loadPreferences).mockResolvedValueOnce(LEAVING_OFF);
  const renderer = await renderUnlocked();

  await ReactTestRenderer.act(async () => emit('background'));
  await ReactTestRenderer.act(async () => emit('active'));
  expect(texts(renderer)).not.toContain('locked');
});

test('with Lock when leaving off, an absence longer than the timeout locks on return', async () => {
  jest.useFakeTimers({
    doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
  });
  jest.mocked(loadPreferences).mockResolvedValueOnce(LEAVING_OFF);
  const renderer = await renderUnlocked();

  await ReactTestRenderer.act(async () => emit('background'));
  jest.setSystemTime(Date.now() + 30000);
  await ReactTestRenderer.act(async () => emit('active'));
  expect(texts(renderer)).not.toContain('locked');

  await ReactTestRenderer.act(async () => emit('background'));
  jest.setSystemTime(Date.now() + 61000);
  await ReactTestRenderer.act(async () => emit('active'));
  expect(texts(renderer)).toContain('locked');
  jest.useRealTimers();
});

test('the Immediately timeout locks on leaving even with Lock when leaving off', async () => {
  jest
    .mocked(loadPreferences)
    .mockResolvedValueOnce({ ...LEAVING_OFF, lockTimeoutMs: 0 });
  const renderer = await renderUnlocked();

  await ReactTestRenderer.act(async () => emit('background'));
  expect(texts(renderer)).toContain('locked');
});
