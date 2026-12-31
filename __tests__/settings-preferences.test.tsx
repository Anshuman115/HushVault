import React from 'react';
import {
  fireEvent,
  renderAsync,
  screen,
  waitFor,
} from '@testing-library/react-native';
import App from '../App';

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
  biometricsAreSupported: jest.fn().mockResolvedValue(false),
  biometricUnlockIsEnabled: jest.fn().mockResolvedValue(false),
  unlockVaultSession: jest.fn().mockResolvedValue({}),
}));
jest.mock('../src/screens/MediaDetailScreen', () => ({}));
jest.mock('../src/screens/RecoveryKeyScreen', () => ({}));
jest.mock('../src/screens/StorageSpacesScreen', () => ({}));
jest.mock('../src/screens/VaultScreen', () => ({}));
jest.mock('../src/screens/HomeScreen', () => {
  const { Text } = require('react-native');
  return {
    HomeScreen: ({ onSettings }: { onSettings: () => void }) => (
      <Text onPress={onSettings}>vault open</Text>
    ),
  };
});
jest.mock('../src/screens/LockedScreen', () => {
  const { Text } = require('react-native');
  return {
    LockedScreen: ({ onUnlock }: { onUnlock: (p: string) => void }) => (
      <Text onPress={() => onUnlock('pw')}>locked</Text>
    ),
  };
});
let mockPreferencesFile: string | null = null;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => mockPreferencesFile !== null,
  readFile: async () => mockPreferencesFile,
  writeFile: async (_path: string, contents: string) => {
    mockPreferencesFile = contents;
  },
}));

async function openSettings() {
  await renderAsync(<App />);
  fireEvent.press(await screen.findByText('locked'));
  fireEvent.press(await screen.findByText('vault open'));
  await screen.findByText('Auto-lock');
}

beforeEach(() => {
  mockPreferencesFile = null;
});

test('auto-lock and theme choices land in the preferences file together', async () => {
  await openSettings();

  fireEvent.press(screen.getByText('Auto-lock'));
  fireEvent.press(screen.getByRole('radio', { name: '15 minutes' }));
  await waitFor(() =>
    expect(JSON.parse(mockPreferencesFile!).lockTimeoutMs).toBe(15 * 60 * 1000),
  );

  fireEvent.press(screen.getByText('Theme'));
  fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
  await waitFor(() =>
    expect(JSON.parse(mockPreferencesFile!)).toMatchObject({
      lockTimeoutMs: 15 * 60 * 1000,
      themeMode: 'dark',
    }),
  );
});

test('the stored theme applies when the app starts', async () => {
  mockPreferencesFile = JSON.stringify({ themeMode: 'dark' });
  await openSettings();
  await waitFor(() => expect(screen.getByText('Dark')).toBeTruthy());
});

const leavingSwitch = () =>
  screen.getByRole('switch', { name: 'Lock when leaving the app' });

test('the Lock when leaving the app switch is saved and read back', async () => {
  await openSettings();
  expect(screen.getByText(/stays open while you use other apps/)).toBeTruthy();
  expect(leavingSwitch()).toBeChecked();

  fireEvent.press(leavingSwitch());
  await waitFor(() =>
    expect(JSON.parse(mockPreferencesFile!).lockWhenLeaving).toBe(false),
  );
  expect(leavingSwitch()).not.toBeChecked();
});

test('a stored Lock when leaving the app choice applies when the app starts', async () => {
  mockPreferencesFile = JSON.stringify({ lockWhenLeaving: false });
  await openSettings();
  await waitFor(() => expect(leavingSwitch()).not.toBeChecked());
});
