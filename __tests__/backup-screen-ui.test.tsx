import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

const mockConfiguredProviderForSync = jest.fn();
const mockSyncItem = jest.fn();

jest.mock('../src/storage/providerRuntime', () => ({
  configuredProviderForSync: (...args: unknown[]) =>
    mockConfiguredProviderForSync(...args),
}));
jest.mock('../src/storage/sync', () => ({
  syncItem: (...args: unknown[]) => mockSyncItem(...args),
}));

import { BackupScreen } from '../src/screens/BackupScreen';

function renderScreen(session: never) {
  return ReactTestRenderer.create(
    <SafeAreaInsetsContext.Provider
      value={{ top: 24, right: 0, bottom: 24, left: 0 }}
    >
      <BackupScreen
        session={session}
        onLock={jest.fn()}
        onConfigureProvider={jest.fn()}
      />
    </SafeAreaInsetsContext.Provider>,
  );
}

const items = [
  {
    id: 'photo-1',
    name: 'Mountain.jpg',
    mimeType: 'image/jpeg',
    size: 120,
    importedAt: '2026-09-15',
    digest: 'p1',
  },
  {
    id: 'video-1',
    name: 'Walk.mp4',
    mimeType: 'video/mp4',
    size: 240,
    importedAt: '2026-09-15',
    digest: 'v1',
  },
  {
    id: 'video-2',
    name: 'Lake.mp4',
    mimeType: 'video/mp4',
    size: 340,
    importedAt: '2026-09-14',
    digest: 'v2',
  },
];

beforeEach(() => {
  mockConfiguredProviderForSync.mockReset();
  mockSyncItem.mockReset();
});

test('shows separate photo and video actions with no-provider state', async () => {
  mockConfiguredProviderForSync.mockResolvedValue(null);
  const session = {
    repository: { listItems: jest.fn(async () => items) },
  } as never;
  let renderer!: ReactTestRenderer.ReactTestRenderer;

  await act(async () => {
    renderer = renderScreen(session);
  });

  expect(
    renderer.root.findByProps({ children: 'No provider connected' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Back up photos' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Back up selected videos (0)' }),
  ).toBeTruthy();
  expect(
    renderer.root.findAllByProps({ children: 'Coming soon' }).length,
  ).toBeGreaterThan(0);
});

test('selection count updates and single-video action stays available', async () => {
  mockConfiguredProviderForSync.mockResolvedValue({
    label: 'Google Drive',
    provider: { upload: jest.fn() },
  });
  const session = {
    repository: { listItems: jest.fn(async () => items) },
  } as never;
  let renderer!: ReactTestRenderer.ReactTestRenderer;

  await act(async () => {
    renderer = renderScreen(session);
  });

  const checkbox = renderer.root.findAllByProps({
    accessibilityRole: 'checkbox',
  })[0];
  await act(async () => {
    checkbox.props.onPress();
  });

  expect(
    renderer.root.findByProps({ children: 'Back up selected videos (1)' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ accessibilityLabel: 'Back up Walk.mp4' }),
  ).toBeTruthy();
});
