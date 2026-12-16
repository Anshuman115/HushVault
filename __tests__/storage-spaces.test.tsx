import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { StorageSpacesScreen } from '../src/screens/StorageSpacesScreen';
import {
  resetCloud,
  seedSpace,
  setNextConnect,
  setNextConnectError,
} from './support/fakeCloudVault';

jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);

const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const navigation = { goBack: jest.fn() } as never;
let alert: jest.SpyInstance;
let renderer: ReactTestRenderer.ReactTestRenderer;

beforeEach(() => {
  resetCloud();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(async () => {
  await act(async () => renderer.unmount());
  alert.mockRestore();
});

async function render() {
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider value={insets}>
        <StorageSpacesScreen
          navigation={navigation}
          route={{ key: 'StorageSpaces', name: 'StorageSpaces' }}
        />
      </SafeAreaInsetsContext.Provider>,
    );
    await Promise.resolve();
  });
}

function has(text: string) {
  return renderer.root.findAllByProps({ children: text }).length > 0;
}

function press(label: string) {
  return act(async () => {
    renderer.root.findByProps({ accessibilityLabel: label }).props.onPress();
    await Promise.resolve();
    await Promise.resolve();
  });
}

test('lists each connected account with its free space', async () => {
  seedSpace({ label: 'one@example.com', freeBytes: 5 * 1024 * 1024 });
  seedSpace({ label: 'two@example.com', freeBytes: null });
  await render();

  expect(has('one@example.com')).toBe(true);
  expect(has('5.0 MB free')).toBe(true);
  expect(has('two@example.com')).toBe(true);
  expect(has('Free space unavailable')).toBe(true);
});

test('says when nothing is connected', async () => {
  await render();

  expect(has('No storage space connected yet.')).toBe(true);
});

test('connecting adds the account to the list', async () => {
  setNextConnect({
    key: 'gdrive:1',
    type: 'gdrive',
    label: 'new@example.com',
    freeBytes: 1024 * 1024,
  });
  await render();

  await press('Connect Google Drive');

  expect(has('new@example.com')).toBe(true);
  expect(has('No storage space connected yet.')).toBe(false);
});

test('cancelling Google sign-in leaves the list unchanged', async () => {
  seedSpace({ label: 'one@example.com' });
  setNextConnect(null);
  await render();

  await press('Connect Google Drive');

  expect(has('one@example.com')).toBe(true);
  expect(
    renderer.root.findByProps({
      accessibilityLabel: 'Disconnect one@example.com',
    }),
  ).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();
});

test('disconnecting asks first and then removes only that account', async () => {
  seedSpace({ label: 'one@example.com' });
  seedSpace({ label: 'two@example.com' });
  await render();

  await press('Disconnect one@example.com');
  expect(has('one@example.com')).toBe(true);
  const buttons = alert.mock.calls[0][2] as Array<{
    text: string;
    onPress?: () => Promise<void>;
  }>;
  await act(async () => {
    await buttons.find(button => button.text === 'Disconnect')!.onPress!();
  });

  expect(has('one@example.com')).toBe(false);
  expect(has('two@example.com')).toBe(true);
});

test('a Google authorization error is shown with its text', async () => {
  seedSpace({ label: 'one@example.com' });
  setNextConnectError(
    'Google did not allow HushVault to use this account. 403',
  );
  await render();

  await press('Connect Google Drive');

  expect(alert).toHaveBeenCalledWith(
    'Could not connect',
    'Google did not allow HushVault to use this account. 403',
  );
  expect(has('one@example.com')).toBe(true);
});
