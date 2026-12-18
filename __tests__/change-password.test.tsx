import React from 'react';
import {
  act,
  fireEvent,
  renderAsync,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ThemeProvider } from '../src/components/ThemeProvider';
import { ToastProvider } from '../src/components/Toast';
import { createVault, VaultConfig } from '../src/crypto/vault';
import { formatRecoveryKey } from '../src/crypto/recovery';
import { ChangePasswordScreen } from '../src/screens/ChangePasswordScreen';
import {
  unlockVaultSession,
  unlockVaultSessionWithRecovery,
} from '../src/domain/vaultSession';
import * as cloud from '../src/platform/cloudVault';
import {
  changedPassword,
  resetCloud,
  seedSpace,
} from './support/fakeCloudVault';
import { resetLibrary, seedItem } from './support/fakeLocalLibrary';

jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf'));
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
let mockStored: VaultConfig;
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: async () => mockStored,
  saveVaultConfig: async (config: VaultConfig) => {
    mockStored = config;
  },
}));
jest.mock('../src/platform/biometrics', () => ({}));
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => false,
}));

const OLD = 'old password long';
const NEW = 'new password long';
const goBack = jest.fn();
const onPasswordChanged = jest.fn();
let original: VaultConfig;
let setup: Awaited<ReturnType<typeof createVault>>;

beforeEach(async () => {
  jest.clearAllMocks();
  resetCloud();
  resetLibrary();
  setup = await createVault(OLD);
  original = setup.config;
  mockStored = original;
  await renderAsync(
    <SafeAreaInsetsContext.Provider
      value={{ top: 0, right: 0, bottom: 0, left: 0 }}
    >
      <ThemeProvider>
        <ToastProvider>
          <ChangePasswordScreen
            navigation={{ goBack } as never}
            route={{ key: 'ChangePassword', name: 'ChangePassword' }}
            onPasswordChanged={onPasswordChanged}
          />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaInsetsContext.Provider>,
  );
});

// Awaits the submit itself: the real scrypt behind it can outlast a findBy timeout under load.
async function fill(current: string, next: string, confirmation = next) {
  fireEvent.changeText(screen.getByLabelText('Current password'), current);
  fireEvent.changeText(screen.getByLabelText('New password'), next);
  fireEvent.changeText(
    screen.getByLabelText('Confirm new password'),
    confirmation,
  );
  await act(async () => {
    await screen
      .UNSAFE_getByProps({ accessibilityLabel: 'Change password' })
      .props.onPress();
  });
}

test('after the change only the new password unlocks, and the recovery key still works', async () => {
  await fill(OLD, NEW);

  expect(await screen.findByText('Password changed')).toBeTruthy();
  expect(goBack).toHaveBeenCalled();
  expect(mockStored.recovery).toEqual(original.recovery);
  expect(mockStored.kdf.salt).not.toEqual(original.kdf.salt);
  expect(onPasswordChanged).toHaveBeenCalledWith(mockStored);
  expect(changedPassword()).toEqual({
    vaultKey: setup.vaultKey,
    config: mockStored,
  });
  await expect(unlockVaultSession(OLD)).rejects.toThrow(
    'Vault password was not accepted',
  );
  expect((await unlockVaultSession(NEW)).vaultKey).toEqual(setup.vaultKey);
  const recovered = await unlockVaultSessionWithRecovery(
    formatRecoveryKey(setup.recoverySecret),
    'another password long',
  );
  expect(recovered.vaultKey).toEqual(setup.vaultKey);
});

test('a wrong current password is refused and nothing changes', async () => {
  await fill('not the password', NEW);

  const field = (await screen.findByText('Current password')).parent!.parent!;
  expect(
    await within(field).findByText('Vault password was not accepted'),
  ).toBeTruthy();
  expect(mockStored).toBe(original);
  expect(changedPassword()).toBeNull();
  expect(goBack).not.toHaveBeenCalled();
});

test.each([
  ['', NEW, NEW, 'Enter your current password.'],
  [OLD, 'short', 'short', 'Use at least 10 characters.'],
  [OLD, NEW, 'different password', 'Passwords do not match.'],
])(
  'current %p, new %p, confirmation %p shows %p and changes nothing',
  async (current, next, confirmation, message) => {
    await fill(current, next, confirmation);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(mockStored).toBe(original);
    expect(changedPassword()).toBeNull();
  },
);

test('a running upload refuses the change', async () => {
  seedSpace({ label: 'a' });
  seedItem({ id: 'one', name: 'one.jpg' });
  await cloud.startUpload(['one'], null);

  await fill(OLD, NEW);

  expect(
    await screen.findByText('Wait for the upload to finish.'),
  ).toBeTruthy();
  expect(mockStored).toBe(original);
  expect(changedPassword()).toBeNull();
});

test('a failed cloud update says so while the new password stays in force on the phone', async () => {
  jest
    .spyOn(cloud, 'changeCloudVaultPassword')
    .mockRejectedValueOnce(new Error('Drive request failed with 500'));

  await fill(OLD, NEW);

  expect(
    await screen.findByText(
      'Password changed on this phone. Could not update the cloud copy: Drive request failed with 500',
    ),
  ).toBeTruthy();
  expect(goBack).not.toHaveBeenCalled();
  await waitFor(() => expect(onPasswordChanged).toHaveBeenCalled());
  expect((await unlockVaultSession(NEW)).vaultKey).toEqual(setup.vaultKey);
});
