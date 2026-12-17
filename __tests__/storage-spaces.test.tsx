import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ToastProvider } from '../src/components/Toast';
import { StorageSpacesScreen } from '../src/screens/StorageSpacesScreen';
import * as cloud from './support/fakeCloudVault';
import { resetLibrary, seedItem } from './support/fakeLocalLibrary';

jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);

const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const navigation = { goBack: jest.fn() } as never;

beforeEach(() => {
  cloud.resetCloud();
  resetLibrary();
});

async function renderScreen() {
  render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <ToastProvider>
        <StorageSpacesScreen
          navigation={navigation}
          route={{ key: 'StorageSpaces', name: 'StorageSpaces' }}
        />
      </ToastProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
}

async function press(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}

test('lists each connected account with its free space', async () => {
  cloud.seedSpace({ label: 'one@example.com', freeBytes: 5 * 1024 * 1024 });
  cloud.seedSpace({ label: 'two@example.com', freeBytes: null });
  await renderScreen();

  expect(screen.getByText('Connected')).toBeTruthy();
  expect(screen.getByText('one@example.com')).toBeTruthy();
  expect(screen.getByText('5.0 MB free')).toBeTruthy();
  expect(screen.getByText('two@example.com')).toBeTruthy();
  expect(screen.getByText('Free space unknown')).toBeTruthy();
});

test('with nothing connected it explains placement and offers Google Drive', async () => {
  await renderScreen();

  expect(
    screen.getByText(
      'Uploads go to the space with the most free space unless you choose one.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Connected')).toBeNull();
  expect(screen.getByRole('button', { name: 'Google Drive' })).toBeTruthy();
});

test('connecting adds the account to the list', async () => {
  cloud.setNextConnect({
    key: 'gdrive:1',
    type: 'gdrive',
    label: 'new@example.com',
    freeBytes: 1024 * 1024,
  });
  await renderScreen();

  await press('Google Drive');

  expect(screen.getByText('new@example.com')).toBeTruthy();
  expect(screen.getByText('Connected')).toBeTruthy();
});

test('Google Drive cannot be pressed again while connecting', async () => {
  let finish: (space: null) => void = () => undefined;
  const connecting = jest
    .spyOn(cloud, 'connectGoogleDrive')
    .mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
  await renderScreen();

  await press('Google Drive');
  expect(screen.queryByRole('button', { name: 'Google Drive' })).toBeNull();

  await act(async () => finish(null));
  expect(screen.getByRole('button', { name: 'Google Drive' })).toBeTruthy();
  expect(connecting).toHaveBeenCalledTimes(1);
});

test('cancelling Google sign-in leaves the list unchanged', async () => {
  cloud.seedSpace({ label: 'one@example.com' });
  cloud.setNextConnect(null);
  await renderScreen();

  await press('Google Drive');

  expect(screen.getByText('one@example.com')).toBeTruthy();
  expect(screen.queryByText(/Could not/)).toBeNull();
});

test('a Google authorization error is shown with its text', async () => {
  cloud.seedSpace({ label: 'one@example.com' });
  cloud.setNextConnectError(
    'Google did not allow HushVault to use this account. 403',
  );
  await renderScreen();

  await press('Google Drive');

  expect(
    screen.getByText(
      'Could not connect: Google did not allow HushVault to use this account. 403',
    ),
  ).toBeTruthy();
  expect(screen.getByText('one@example.com')).toBeTruthy();
});

test('disconnecting asks first and then removes only that account', async () => {
  cloud.seedSpace({ label: 'one@example.com' });
  cloud.seedSpace({ label: 'two@example.com' });
  await renderScreen();

  await press('one@example.com');
  await press('Disconnect');
  expect(screen.getByText('Disconnect one@example.com?')).toBeTruthy();
  expect(screen.getByText('two@example.com')).toBeTruthy();
  await press('Disconnect');

  expect(screen.queryByText('one@example.com')).toBeNull();
  expect(screen.getByText('two@example.com')).toBeTruthy();
});

test('cancelling the confirmation keeps the account', async () => {
  cloud.seedSpace({ label: 'one@example.com' });
  await renderScreen();

  await press('one@example.com');
  await press('Disconnect');
  await press('Cancel');

  expect(screen.queryByText('Disconnect one@example.com?')).toBeNull();
  expect(screen.getByText('one@example.com')).toBeTruthy();
});

test('disconnecting is refused while an upload runs', async () => {
  cloud.seedSpace({ label: 'one@example.com' });
  seedItem({ id: 'a', name: 'a.jpg' });
  await cloud.startUpload(['a'], null);
  await renderScreen();

  await press('one@example.com');
  await press('Disconnect');
  await press('Disconnect');

  expect(
    screen.getByText('Could not disconnect: Wait for the upload to finish.'),
  ).toBeTruthy();
  expect(screen.getByText('one@example.com')).toBeTruthy();
});
