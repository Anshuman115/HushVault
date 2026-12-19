import React, { useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  act,
  fireEvent,
  renderAsync,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { themes } from '../src/theme';
import { version } from '../package.json';
import { ThemeProvider } from '../src/components/ThemeProvider';
import { ToastProvider } from '../src/components/Toast';
import { loadLibrary } from '../src/platform/libraryStore';
import { SettingsScreen } from '../src/screens/SettingsScreen';
import {
  biometricsAreSupported,
  biometricUnlockIsEnabled,
  enableBiometricUnlock,
} from '../src/domain/vaultSession';
import { resetCloud, seedSpace } from './support/fakeCloudVault';
import {
  emitLibraryChanges,
  resetLibrary,
  seedItem,
} from './support/fakeLocalLibrary';

jest.mock('../src/domain/vaultSession', () => ({
  biometricsAreSupported: jest.fn(async () => false),
  biometricUnlockIsEnabled: jest.fn(async () => false),
  enableBiometricUnlock: jest.fn(),
  disableBiometricUnlock: jest.fn(),
}));
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
let mockPreferencesFile: string | null = null;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => mockPreferencesFile !== null,
  readFile: async () => mockPreferencesFile,
  writeFile: async (_path: string, contents: string) => {
    mockPreferencesFile = contents;
  },
}));

const session = { vaultKey: new Uint8Array(32) } as never;
let focusListeners: Array<() => void> = [];
const navigate = jest.fn();
const navigation = {
  goBack: jest.fn(),
  navigate,
  addListener: (_event: string, listener: () => void) => {
    focusListeners.push(listener);
    return () => {
      focusListeners = focusListeners.filter(item => item !== listener);
    };
  },
} as never;

function Host({ onLock }: { onLock: () => void }) {
  const [timeoutMs, setTimeoutMs] = useState(300000);
  const [lockWhenLeaving, setLockWhenLeaving] = useState(true);
  return (
    <SafeAreaInsetsContext.Provider
      value={{ top: 24, right: 0, bottom: 24, left: 0 }}
    >
      <ThemeProvider>
        <ToastProvider>
          <SettingsScreen
            navigation={navigation}
            route={{ key: 'Settings', name: 'Settings' }}
            session={session}
            onLock={onLock}
            timeoutMs={timeoutMs}
            onTimeoutChange={setTimeoutMs}
            lockWhenLeaving={lockWhenLeaving}
            onLockWhenLeavingChange={setLockWhenLeaving}
          />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaInsetsContext.Provider>
  );
}

async function renderSettings(onLock = jest.fn()) {
  await act(async () => {
    await loadLibrary();
  });
  await renderAsync(<Host onLock={onLock} />);
}

beforeEach(() => {
  mockPreferencesFile = null;
  focusListeners = [];
  resetCloud();
  resetLibrary();
  jest.clearAllMocks();
});

test('settings groups its rows into Security, Storage, Appearance and About', async () => {
  await renderSettings();
  for (const heading of ['Security', 'Storage', 'Appearance', 'About']) {
    expect(screen.getByText(heading)).toBeTruthy();
  }
  expect(screen.getByText('Auto-lock')).toBeTruthy();
  expect(screen.getByText('5 minutes')).toBeTruthy();
  expect(screen.getByText('Version')).toBeTruthy();
  expect(screen.getByText(version)).toBeTruthy();
});

test('choosing Dark in the Theme sheet applies dark colors and stores the choice', async () => {
  await renderSettings();
  expect(screen.getByText('Settings')).toHaveStyle({
    color: themes.light.text,
  });
  expect(screen.getByText('System')).toBeTruthy();

  fireEvent.press(screen.getByText('Theme'));
  fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));

  expect(screen.getByText('Settings')).toHaveStyle({ color: themes.dark.text });
  expect(screen.getByText('Dark')).toBeTruthy();
  await waitFor(() =>
    expect(JSON.parse(mockPreferencesFile!).themeMode).toBe('dark'),
  );
});

test('the Theme sheet opens on the stored choice', async () => {
  mockPreferencesFile = JSON.stringify({ themeMode: 'light' });
  await renderSettings();
  expect(screen.getByText('Light')).toBeTruthy();
  fireEvent.press(screen.getByText('Theme'));
  expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Dark' })).not.toBeChecked();
});

test('picking an auto-lock time closes the sheet and shows the new value', async () => {
  await renderSettings();
  fireEvent.press(screen.getByText('Auto-lock'));
  expect(screen.getByRole('radio', { name: '5 minutes' })).toBeChecked();
  fireEvent.press(screen.getByRole('radio', { name: '15 minutes' }));
  expect(screen.getByText('15 minutes')).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
});

test('Lock now locks the vault', async () => {
  const onLock = jest.fn();
  await renderSettings(onLock);
  fireEvent.press(screen.getByText('Lock now'));
  expect(onLock).toHaveBeenCalledTimes(1);
});

test('storage summary shows phone and catalogued space copies', async () => {
  seedItem({ id: 'phone', name: 'Phone', size: 3 * 1_000_000 });
  seedItem({
    id: 'uploaded',
    name: 'Uploaded',
    size: 2 * 1_000_000,
    state: 'uploaded',
    spaceLabel: 'one@example.com',
  });
  seedItem({
    id: 'cloud-only',
    name: 'Cloud only',
    size: 4 * 1_000_000,
    state: 'cloudOnly',
    spaceLabel: 'one@example.com',
    spaceConnected: false,
  });
  seedItem({
    id: 'other-space',
    name: 'Other space',
    size: 1_000_000,
    state: 'uploaded',
    spaceLabel: 'two@example.com',
  });

  await renderSettings();

  expect(screen.getByText('On this phone')).toBeTruthy();
  expect(screen.getByText('6.0 MB · 3 items')).toBeTruthy();
  expect(screen.getByText('one@example.com')).toBeTruthy();
  expect(screen.getByText('6.0 MB · 2 items')).toBeTruthy();
  expect(screen.getByText('two@example.com')).toBeTruthy();
  expect(screen.getByText('1.0 MB · 1 item')).toBeTruthy();
});

test('storage summary lists an R2 space by its bucket name', async () => {
  seedSpace({ label: 'one@example.com' });
  seedSpace({
    key: 'r2:acct/photos',
    type: 'r2',
    label: 'photos',
    limitBytes: 10_000_000_000,
  });
  seedItem({
    id: 'in-bucket',
    name: 'In bucket',
    size: 2 * 1_000_000,
    state: 'cloudOnly',
    spaceLabel: 'photos',
  });

  await renderSettings();

  expect(screen.getByText('2 connected')).toBeTruthy();
  expect(screen.getByText('photos')).toBeTruthy();
  expect(screen.getByText('2.0 MB · 1 item')).toBeTruthy();
});

test('storage summary shows only the phone row when no copies are in spaces', async () => {
  seedItem({ id: 'phone', name: 'Phone', size: 1024 });

  await renderSettings();

  expect(screen.getByText('On this phone')).toBeTruthy();
  expect(screen.queryByText('None connected')).toBeTruthy();
  expect(screen.queryByText('phone@example.com')).toBeNull();
});

test('storage summary follows the library while the screen stays open', async () => {
  seedItem({ id: 'phone', name: 'Phone', size: 3 * 1_000_000 });
  await renderSettings();
  expect(screen.getByText('3.0 MB · 1 item')).toBeTruthy();

  seedItem({ id: 'more', name: 'More', size: 2 * 1_000_000 });
  act(() => emitLibraryChanges());

  expect(screen.getByText('5.0 MB · 2 items')).toBeTruthy();
});

test('storage spaces shows how many accounts are connected and refreshes on return', async () => {
  seedSpace({ label: 'one@example.com' });
  seedSpace({ label: 'two@example.com' });
  await renderSettings();
  expect(screen.getByText('2 connected')).toBeTruthy();

  seedSpace({ label: 'three@example.com' });
  await act(async () => focusListeners.forEach(listener => listener()));
  expect(screen.getByText('3 connected')).toBeTruthy();

  fireEvent.press(screen.getByText('Storage spaces'));
  expect(navigate).toHaveBeenCalledWith('StorageSpaces');
});

test('the Change password row opens the Change password screen', async () => {
  await renderSettings();
  fireEvent.press(screen.getByText('Change password'));
  expect(navigate).toHaveBeenCalledWith('ChangePassword');
});

test('fingerprint unlock is disabled with a hint when the phone has no fingerprint', async () => {
  await renderSettings();
  expect(
    screen.getByText('Set up a fingerprint in phone settings'),
  ).toBeTruthy();
  expect(
    screen.getByRole('switch', { name: 'Fingerprint unlock' }),
  ).toBeDisabled();
});

test('fingerprint unlock becomes available when the app returns after enrolling a fingerprint', async () => {
  let notify: (state: AppStateStatus) => void = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    notify = handler as (state: AppStateStatus) => void;
    return { remove: jest.fn() };
  });
  await renderSettings();
  expect(
    screen.getByRole('switch', { name: 'Fingerprint unlock' }),
  ).toBeDisabled();

  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  await act(async () => notify('active'));

  expect(
    screen.getByRole('switch', { name: 'Fingerprint unlock' }),
  ).toBeEnabled();
  expect(
    screen.queryByText('Set up a fingerprint in phone settings'),
  ).toBeNull();
});

test('fingerprint unlock starts on when a key is stored and the hardware supports it', async () => {
  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  jest.mocked(biometricUnlockIsEnabled).mockResolvedValueOnce(true);
  await renderSettings();
  const toggle = screen.getByRole('switch', { name: 'Fingerprint unlock' });
  expect(toggle).toBeChecked();
  expect(toggle).toBeEnabled();
  expect(
    screen.queryByText('Set up a fingerprint in phone settings'),
  ).toBeNull();
});

test('turning fingerprint unlock on switches it on once the prompt succeeds', async () => {
  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  jest.mocked(enableBiometricUnlock).mockResolvedValueOnce(true);
  await renderSettings();
  await act(async () => {
    fireEvent.press(screen.getByRole('switch', { name: 'Fingerprint unlock' }));
  });
  expect(
    screen.getByRole('switch', { name: 'Fingerprint unlock' }),
  ).toBeChecked();
});

test('dismissing the turn-on fingerprint prompt keeps the switch off with no message', async () => {
  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  jest.mocked(enableBiometricUnlock).mockResolvedValueOnce(false);
  await renderSettings();
  await act(async () => {
    fireEvent.press(screen.getByRole('switch', { name: 'Fingerprint unlock' }));
  });
  expect(
    screen.queryByText('Set up a screen lock on this device first.'),
  ).toBeNull();
  expect(
    screen.getByRole('switch', { name: 'Fingerprint unlock' }),
  ).not.toBeChecked();
});

test('a fingerprint failure shows its reason and leaves the switch off', async () => {
  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  jest
    .mocked(enableBiometricUnlock)
    .mockRejectedValueOnce(new Error('Too many attempts'));
  await renderSettings();
  await act(async () => {
    fireEvent.press(screen.getByRole('switch', { name: 'Fingerprint unlock' }));
  });
  expect(screen.getByText('Too many attempts')).toBeTruthy();
  expect(
    screen.getByRole('switch', { name: 'Fingerprint unlock' }),
  ).not.toBeChecked();
});
