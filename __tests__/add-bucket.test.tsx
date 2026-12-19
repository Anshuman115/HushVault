import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ToastProvider } from '../src/components/Toast';
import { AddBucketScreen } from '../src/screens/AddBucketScreen';
import * as cloud from './support/fakeCloudVault';

jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);

const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const goBack = jest.fn();

beforeEach(() => {
  goBack.mockClear();
  cloud.resetCloud();
});

async function renderScreen(name: 'AddR2' | 'AddS3' = 'AddR2') {
  render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <ToastProvider>
        <AddBucketScreen
          navigation={{ goBack } as never}
          route={{ key: name, name }}
        />
      </ToastProvider>
    </SafeAreaInsetsContext.Provider>,
  );
}

function enter(label: string, value: string) {
  fireEvent.changeText(screen.getByLabelText(label), value);
}

function fill() {
  enter('Account ID', '  acct  ');
  enter('Access Key ID', 'key-id');
  enter('Secret Access Key', 'secret\n');
  enter('Bucket name', ' photos ');
}

async function connect() {
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Connect' }));
  });
}

test('shows the dashboard steps and the free-tier facts', async () => {
  await renderScreen();

  expect(
    screen.getByText(
      '1. In the Cloudflare dashboard open R2 and create a bucket.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText(
      '2. Create an R2 API token with Object Read & Write, limited to that bucket.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText(
      '3. Copy the Account ID, Access Key ID and Secret Access Key here.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText(
      'Free: 10 GB stored, 1 million writes and 10 million reads a month. Cloudflare needs a card on the account to turn R2 on.',
    ),
  ).toBeTruthy();
  expect(screen.getByDisplayValue('10')).toBeTruthy();
});

test('the secret access key is hidden until shown', async () => {
  await renderScreen();

  expect(screen.getByLabelText('Secret Access Key').props.secureTextEntry).toBe(
    true,
  );
  expect(screen.getByLabelText('Account ID').props.secureTextEntry).toBeFalsy();
});

test('an empty field is refused and nothing is sent', async () => {
  await renderScreen();
  fill();
  enter('Bucket name', '   ');

  await connect();

  expect(screen.getByText('Enter the Bucket name.')).toBeTruthy();
  expect(cloud.connectedR2()).toBeNull();
  expect(goBack).not.toHaveBeenCalled();
});

test('a size limit that is not above zero is refused', async () => {
  await renderScreen();
  fill();
  enter('Size limit (GB)', 'lots');

  await connect();

  expect(screen.getByText('Enter a size limit in GB, above 0.')).toBeTruthy();
  expect(cloud.connectedR2()).toBeNull();
});

test('connecting sends the trimmed values and the limit, shows a toast and goes back', async () => {
  await renderScreen();
  fill();
  enter('Size limit (GB)', '2.5');

  await connect();

  expect(cloud.connectedR2()).toEqual({
    accountId: 'acct',
    accessKeyId: 'key-id',
    secretAccessKey: 'secret',
    bucket: 'photos',
    limitBytes: 2_500_000_000,
  });
  expect(await cloud.listSpaces()).toEqual([
    expect.objectContaining({ key: 'r2:acct/photos', label: 'photos' }),
  ]);
  expect(screen.getByText('photos connected')).toBeTruthy();
  expect(goBack).toHaveBeenCalledTimes(1);
});

test('the default limit is 10 GB', async () => {
  await renderScreen();
  fill();

  await connect();

  expect(cloud.connectedR2()!.limitBytes).toBe(10_000_000_000);
});

test('an error from Cloudflare shows under the form and adds no space', async () => {
  cloud.setNextConnectError('Cloudflare rejected these keys.');
  await renderScreen();
  fill();

  await connect();

  expect(screen.getByText('Cloudflare rejected these keys.')).toBeTruthy();
  expect(await cloud.listSpaces()).toEqual([]);
  expect(goBack).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Connect' })).toBeTruthy();
});

function fillS3(endpoint = ' https://s3.us-west-004.backblazeb2.com ') {
  enter('Endpoint URL', endpoint);
  enter('Region', ' us-west-004 ');
  enter('Bucket name', ' photos ');
  enter('Access key ID', 'key-id');
  enter('Secret access key', 'secret\n');
}

test('the S3 form has its own fields, two help lines and no R2 steps', async () => {
  await renderScreen('AddS3');

  for (const label of [
    'Endpoint URL',
    'Region',
    'Bucket name',
    'Access key ID',
    'Secret access key',
    'Size limit (GB)',
  ]) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
  expect(screen.queryByLabelText('Account ID')).toBeNull();
  expect(screen.queryByText(/Cloudflare/)).toBeNull();
  expect(
    screen.getByText(
      'The S3 endpoint from your provider, like https://s3.us-west-004.backblazeb2.com',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText('From your provider. Use auto if it does not name one.'),
  ).toBeTruthy();
  expect(screen.getByLabelText('Secret access key').props.secureTextEntry).toBe(
    true,
  );
  expect(screen.getByDisplayValue('10')).toBeTruthy();
});

test('an endpoint that is not https is refused and nothing is sent', async () => {
  await renderScreen('AddS3');
  fillS3('http://192.168.1.5:9000');

  await connect();

  expect(
    screen.getByText('The endpoint must start with https://.'),
  ).toBeTruthy();
  expect(cloud.connectedS3()).toBeNull();
  expect(goBack).not.toHaveBeenCalled();
});

test('an empty S3 field is refused', async () => {
  await renderScreen('AddS3');
  fillS3();
  enter('Region', ' ');

  await connect();

  expect(screen.getByText('Enter the Region.')).toBeTruthy();
  expect(cloud.connectedS3()).toBeNull();
});

test('connecting S3 sends the trimmed values and the limit, shows a toast and goes back', async () => {
  await renderScreen('AddS3');
  fillS3();
  enter('Size limit (GB)', '2.5');

  await connect();

  expect(cloud.connectedS3()).toEqual({
    endpoint: 'https://s3.us-west-004.backblazeb2.com',
    region: 'us-west-004',
    accessKeyId: 'key-id',
    secretAccessKey: 'secret',
    bucket: 'photos',
    limitBytes: 2_500_000_000,
  });
  expect(cloud.connectedR2()).toBeNull();
  expect(await cloud.listSpaces()).toEqual([
    expect.objectContaining({
      key: 's3:s3.us-west-004.backblazeb2.com/photos',
      type: 's3',
      label: 'photos',
    }),
  ]);
  expect(screen.getByText('photos connected')).toBeTruthy();
  expect(goBack).toHaveBeenCalledTimes(1);
});
