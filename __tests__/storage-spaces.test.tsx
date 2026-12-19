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

beforeEach(() => {
  focusListeners = [];
  navigate.mockClear();
  cloud.resetCloud();
  resetLibrary();
});

const bucket = {
  key: 'r2:acct/photos',
  type: 'r2' as const,
  label: 'photos',
  limitBytes: 10_000_000_000,
  freeBytes: 4_000_000_000,
};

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
  cloud.seedSpace({ label: 'one@example.com', freeBytes: 5 * 1_000_000 });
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
    freeBytes: 1_000_000,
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

test('Cloudflare R2 opens the Add Cloudflare R2 screen', async () => {
  await renderScreen();

  await press('Cloudflare R2');

  expect(navigate).toHaveBeenCalledWith('AddR2');
});

test('S3-compatible storage opens the Add S3 screen', async () => {
  await renderScreen();

  await press('S3-compatible storage');

  expect(navigate).toHaveBeenCalledWith('AddS3');
});

test('an S3 space shows its bucket, free space and limit, and can change the limit and disconnect', async () => {
  cloud.seedSpace({
    key: 's3:s3.example.com/vault',
    type: 's3',
    label: 'vault',
    limitBytes: 10_000_000_000,
    freeBytes: 4_000_000_000,
  });
  await renderScreen();
  expect(screen.getByText('vault')).toBeTruthy();
  expect(screen.getByText('4.0 GB free')).toBeTruthy();
  expect(screen.getByText('Limit 10 GB')).toBeTruthy();

  await press('vault');
  await press('Change size limit');
  fireEvent.changeText(screen.getByLabelText('Size limit (GB)'), '12.5');
  await press('Save');
  expect(screen.getByText('Limit 12.5 GB')).toBeTruthy();

  await press('vault');
  await press('Disconnect');
  await press('Disconnect');
  expect(screen.queryByText('vault')).toBeNull();
});

test('a space added on the Add Cloudflare R2 screen is listed when this screen is shown again', async () => {
  await renderScreen();
  expect(screen.queryByText('photos')).toBeNull();

  await cloud.connectR2({
    accountId: 'acct',
    accessKeyId: 'id',
    secretAccessKey: 'secret',
    bucket: 'photos',
    limitBytes: 10_000_000_000,
  });
  await act(async () => focusListeners.forEach(listener => listener()));

  expect(screen.getByText('photos')).toBeTruthy();
  expect(screen.getByText('Limit 10 GB')).toBeTruthy();
  expect(screen.getByText('10.0 GB free')).toBeTruthy();
});

test('the limit row and the dialog show the exact limit', async () => {
  cloud.seedSpace({ ...bucket, limitBytes: 1_000_000 });
  await renderScreen();
  expect(screen.getByText('Limit 1 MB')).toBeTruthy();

  await press('photos');
  await press('Change size limit');
  expect(screen.getByDisplayValue('0.001')).toBeTruthy();
  await press('Save');
  expect(screen.getByText('Limit 1 MB')).toBeTruthy();
});

test('a full space says Full', async () => {
  cloud.seedSpace({ label: 'one@example.com', freeBytes: 0 });
  await renderScreen();
  expect(screen.getByText('Full')).toBeTruthy();
});

test('only an R2 space shows a limit and offers to change it', async () => {
  cloud.seedSpace({ label: 'one@example.com' });
  cloud.seedSpace(bucket);
  await renderScreen();
  expect(screen.getAllByText(/^Limit /)).toHaveLength(1);

  await press('one@example.com');
  expect(screen.queryByText('Change size limit')).toBeNull();

  await press('photos');
  expect(screen.getByText('Change size limit')).toBeTruthy();
});

test('changing the limit of an R2 space updates its row and free space', async () => {
  cloud.seedSpace(bucket);
  await renderScreen();

  await press('photos');
  await press('Change size limit');
  expect(screen.getByDisplayValue('10')).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Size limit (GB)'), '12.5');
  await press('Save');

  expect(screen.getByText('Limit 12.5 GB')).toBeTruthy();
  expect(screen.getByText('6.5 GB free')).toBeTruthy();
  expect(screen.queryByText('Size limit')).toBeNull();
});

test('a limit that is not above zero is refused and the limit stays', async () => {
  cloud.seedSpace(bucket);
  await renderScreen();

  await press('photos');
  await press('Change size limit');
  fireEvent.changeText(screen.getByLabelText('Size limit (GB)'), '0');
  await press('Save');

  expect(screen.getByText('Enter a size limit in GB, above 0.')).toBeTruthy();
  await press('Cancel');
  expect(screen.getByText('Limit 10 GB')).toBeTruthy();
});

test('an R2 space can be disconnected', async () => {
  cloud.seedSpace(bucket);
  await renderScreen();

  await press('photos');
  await press('Disconnect');
  await press('Disconnect');

  expect(screen.queryByText('photos')).toBeNull();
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
