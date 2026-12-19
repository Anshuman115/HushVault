import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { BackHandler } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { OpenVaultScreen } from '../src/screens/OpenVaultScreen';
import { createVault, unlockVault } from '../src/crypto/vault';
import { formatRecoveryKey } from '../src/crypto/recovery';
import { saveVaultConfig } from '../src/platform/secureConfig';
import {
  connectedR2,
  connectedS3,
  listSpaces,
  openedVault,
  resetCloud,
  seedVault,
  setNextConnect,
  setNextConnectError,
} from './support/fakeCloudVault';

jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf'));
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/biometrics', () => ({}));
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn(),
  saveVaultConfig: jest.fn(),
}));

const space = {
  key: 'gdrive:1',
  type: 'gdrive' as const,
  label: 'me@example.com',
  freeBytes: null,
};
const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const onBack = jest.fn();
const onOpened = jest.fn();
let renderer: ReactTestRenderer.ReactTestRenderer;

beforeEach(() => {
  resetCloud();
  onBack.mockReset();
  onOpened.mockReset();
  jest.mocked(saveVaultConfig).mockReset();
  setNextConnect(space);
});

afterEach(async () => {
  await act(async () => renderer.unmount());
});

async function render() {
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider value={insets}>
        <OpenVaultScreen onBack={onBack} onOpened={onOpened} />
      </SafeAreaInsetsContext.Provider>,
    );
  });
}

function has(text: string) {
  return renderer.root.findAllByProps({ children: text }).length > 0;
}

function press(label: string) {
  return act(async () => {
    await renderer.root
      .findByProps({ accessibilityLabel: label })
      .props.onPress();
  });
}

function enter(label: string, value: string) {
  return act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: label })
      .props.onChangeText(value);
  });
}

async function vaultInAccount(password = 'old password long') {
  const setup = await createVault(password);
  seedVault(space.key, JSON.stringify(setup.config));
  return setup;
}

async function connect() {
  await render();
  await press('Connect Google Drive');
}

const bucketKey = 'r2:acct/photos';

async function connectR2Bucket() {
  await render();
  await act(async () => {
    renderer.root
      .findAll(
        node =>
          node.props.accessibilityRole === 'radio' &&
          node.findAllByProps({ children: 'Cloudflare R2' }).length > 0,
      )[0]
      .props.onPress();
  });
  await enter('Account ID', ' acct ');
  await enter('Access Key ID', 'key-id');
  await enter('Secret Access Key', 'secret');
  await enter('Bucket name', 'photos');
  await press('Connect Cloudflare R2');
}

async function useRecoveryKey() {
  await act(async () => {
    renderer.root
      .findAll(
        node =>
          node.props.accessibilityRole === 'radio' &&
          node.findAllByProps({ children: 'Recovery key' }).length > 0,
      )[0]
      .props.onPress();
  });
}

test('connecting an account that holds a vault asks for the password', async () => {
  await vaultInAccount();

  await connect();

  expect(has('me@example.com')).toBe(true);
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: 'Vault password' })
      .length,
  ).toBeGreaterThan(0);
});

test('a vault in an R2 bucket asks for the password and unlocks', async () => {
  const setup = await createVault('old password long');
  seedVault(bucketKey, JSON.stringify(setup.config));

  await connectR2Bucket();

  expect(connectedR2()).toEqual({
    accountId: 'acct',
    accessKeyId: 'key-id',
    secretAccessKey: 'secret',
    bucket: 'photos',
    limitBytes: 10_000_000_000,
  });
  expect(has('photos')).toBe(true);
  await enter('Vault password', 'old password long');
  await press('Unlock');
  expect(onOpened.mock.calls[0][0].vaultKey).toEqual(setup.vaultKey);
  expect(openedVault()!.config).toEqual(setup.config);
});

test('a vault in an S3-compatible bucket asks for the password and unlocks', async () => {
  const setup = await createVault('old password long');
  seedVault('s3:s3.example.com/photos', JSON.stringify(setup.config));
  await render();
  await act(async () => {
    renderer.root
      .findAll(
        node =>
          node.props.accessibilityRole === 'radio' &&
          node.findAllByProps({ children: 'S3-compatible' }).length > 0,
      )[0]
      .props.onPress();
  });
  await enter('Endpoint URL', ' https://s3.example.com ');
  await enter('Region', 'auto');
  await enter('Bucket name', 'photos');
  await enter('Access key ID', 'key-id');
  await enter('Secret access key', 'secret');
  await press('Connect S3-compatible storage');

  expect(connectedS3()).toEqual({
    endpoint: 'https://s3.example.com',
    region: 'auto',
    accessKeyId: 'key-id',
    secretAccessKey: 'secret',
    bucket: 'photos',
    limitBytes: 10_000_000_000,
  });
  await enter('Vault password', 'old password long');
  await press('Unlock');
  expect(onOpened.mock.calls[0][0].vaultKey).toEqual(setup.vaultKey);
});

test('a bucket without a vault says so and is disconnected', async () => {
  await connectR2Bucket();

  expect(has('No HushVault vault in this account')).toBe(true);
  expect(await listSpaces()).toEqual([]);
});

test('an error from Cloudflare is shown and nothing is connected', async () => {
  setNextConnectError('Bucket photos was not found.');

  await connectR2Bucket();

  expect(has('Bucket photos was not found.')).toBe(true);
  expect(await listSpaces()).toEqual([]);
});

test('going back from a connected R2 bucket disconnects it', async () => {
  const setup = await createVault('old password long');
  seedVault(bucketKey, JSON.stringify(setup.config));
  await connectR2Bucket();

  await press('Back');

  expect(await listSpaces()).toEqual([]);
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('an account without a vault says so and is disconnected', async () => {
  await connect();

  expect(has('No HushVault vault in this account')).toBe(true);
  expect(await listSpaces()).toEqual([]);
});

test('cancelling Google sign-in changes nothing', async () => {
  setNextConnect(null);

  await connect();

  expect(has('Connect Google Drive')).toBe(true);
  expect(renderer.root.findAllByProps({ accessibilityRole: 'alert' })).toEqual(
    [],
  );
});

test('a wrong password shows an error and can be retried', async () => {
  const setup = await vaultInAccount();
  await connect();

  await enter('Vault password', 'not the password');
  await press('Unlock');

  expect(has('Vault password was not accepted')).toBe(true);
  expect(onOpened).not.toHaveBeenCalled();
  expect(openedVault()).toBeNull();
  expect(saveVaultConfig).not.toHaveBeenCalled();

  await enter('Vault password', 'old password long');
  await press('Unlock');

  expect(onOpened).toHaveBeenCalledTimes(1);
  expect(onOpened.mock.calls[0][0].vaultKey).toEqual(setup.vaultKey);
  expect(openedVault()!.vaultKey).toEqual(setup.vaultKey);
  expect(openedVault()!.config).toEqual(setup.config);
  expect(saveVaultConfig).toHaveBeenCalledWith(setup.config);
});

test('the password opens the right vault when an account holds several', async () => {
  const other = await createVault('another long password');
  seedVault(space.key, JSON.stringify(other.config));
  const mine = await vaultInAccount();
  await connect();

  await enter('Vault password', 'old password long');
  await press('Unlock');

  expect(onOpened.mock.calls[0][0].config.vaultId).toBe(mine.config.vaultId);
});

test('the recovery key opens the vault and the new password is what vault.json carries', async () => {
  const setup = await vaultInAccount();
  await connect();
  await useRecoveryKey();

  await enter('Recovery key', 'not a recovery key');
  await enter('New vault password', 'new password long');
  await enter('Confirm new password', 'new password long');
  await press('Recover vault');
  expect(has('Invalid recovery key')).toBe(true);

  await enter('Recovery key', formatRecoveryKey(new Uint8Array(32).fill(3)));
  await press('Recover vault');
  expect(has('Recovery key was not accepted')).toBe(true);
  expect(onOpened).not.toHaveBeenCalled();

  await enter('Recovery key', formatRecoveryKey(setup.recoverySecret));
  await press('Recover vault');

  const published = openedVault()!.config;
  expect(onOpened).toHaveBeenCalledTimes(1);
  expect(saveVaultConfig).toHaveBeenCalledWith(published);
  expect(published.vaultId).toBe(setup.config.vaultId);
  expect(published.recovery).toEqual(setup.config.recovery);
  expect(await unlockVault('new password long', published)).toEqual(
    setup.vaultKey,
  );
  await expect(unlockVault('old password long', published)).rejects.toThrow();
});

test('the recovery path needs a new password that is long enough and confirmed', async () => {
  const setup = await vaultInAccount();
  await connect();
  await useRecoveryKey();
  await enter('Recovery key', formatRecoveryKey(setup.recoverySecret));

  await enter('New vault password', 'short');
  await enter('Confirm new password', 'short');
  await press('Recover vault');
  expect(has('Use at least 10 characters.')).toBe(true);

  await enter('New vault password', 'new password long');
  await press('Recover vault');
  expect(has('Passwords do not match.')).toBe(true);
  expect(openedVault()).toBeNull();
});

test('going back disconnects the account that was connected', async () => {
  await vaultInAccount();
  await connect();

  await press('Back');

  expect(await listSpaces()).toEqual([]);
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('hardware Back goes back and disconnects the account', async () => {
  const subscribe = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
  await vaultInAccount();
  await connect();

  const hardwareBack = subscribe.mock.calls.at(-1)![1];
  await act(async () => {
    expect(hardwareBack({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(
      true,
    );
  });
  subscribe.mockRestore();

  expect(await listSpaces()).toEqual([]);
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('a Google authorization error is shown on the screen and nothing is connected', async () => {
  setNextConnectError(
    'Google did not allow HushVault to use this account. 403 access_denied',
  );

  await connect();

  expect(
    has(
      'Google did not allow HushVault to use this account. 403 access_denied',
    ),
  ).toBe(true);
  expect(has('Connect Google Drive')).toBe(true);
});
