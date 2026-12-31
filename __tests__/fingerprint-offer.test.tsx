import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import App from '../App';
import { createVault } from '../src/crypto/vault';
import { formatRecoveryKey } from '../src/crypto/recovery';
import {
  biometricUnlockIsEnabled,
  biometricsAreSupported,
  enableBiometricUnlock,
} from '../src/platform/biometrics';
import { loadVaultConfig } from '../src/platform/secureConfig';
import {
  resetCloud,
  seedVault,
  setNextConnect,
} from './support/fakeCloudVault';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf'));
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/biometrics', () => ({
  biometricUnlockIsAvailable: jest.fn().mockResolvedValue(false),
  biometricsAreSupported: jest.fn(),
  biometricUnlockIsEnabled: jest.fn(),
  enableBiometricUnlock: jest.fn(),
}));
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn(),
  saveVaultConfig: jest.fn(),
}));
jest.mock('../src/platform/preferences', () => ({
  loadPreferences: jest.fn().mockResolvedValue({
    lockTimeoutMs: 60000,
    galleryViews: {},
    themeMode: 'system',
    galleryColumns: 3,
  }),
  savePreferences: jest.fn(),
}));
jest.mock('../src/platform/recoveryKeyExport', () => ({
  saveRecoveryKeyToFile: jest.fn(),
}));
jest.mock('../src/screens/MediaDetailScreen', () => ({}));
jest.mock('../src/screens/SettingsScreen', () => ({}));
jest.mock('../src/screens/StorageSpacesScreen', () => ({}));
jest.mock('../src/screens/VaultScreen', () => ({}));
jest.mock('../src/screens/HomeScreen', () => {
  const { Text: T } = require('react-native');
  return { HomeScreen: () => <T>vault open</T> };
});

const OFFER = 'Unlock with fingerprint?';
const password = 'a long enough password';
let renderer: ReactTestRenderer.ReactTestRenderer;

beforeEach(() => {
  resetCloud();
  jest.mocked(loadVaultConfig).mockResolvedValue(null);
  jest.mocked(biometricsAreSupported).mockResolvedValue(true);
  jest.mocked(biometricUnlockIsEnabled).mockResolvedValue(false);
  jest.mocked(enableBiometricUnlock).mockReset().mockResolvedValue(true);
});

afterEach(async () => {
  await act(async () => renderer.unmount());
});

async function start() {
  await act(async () => {
    renderer = ReactTestRenderer.create(<App />);
  });
}

function texts() {
  return renderer.root
    .findAllByType(Text)
    .map(node => String(node.props.children));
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

async function createVaultToTheEnd() {
  await start();
  await press('Create vault');
  await enter('Password', password);
  await enter('Confirm password', password);
  await press('Create vault');
  const key = (
    renderer.root.findByProps({ accessibilityLabel: 'Recovery key' }).props
      .children as string
  ).replace(/\s/g, '');
  await enter('Confirm saved key', key);
  await press('Continue');
}

async function lockedVault() {
  const setup = await createVault(password);
  jest.mocked(loadVaultConfig).mockResolvedValue(setup.config);
  await start();
  return setup;
}

test('a new vault offers fingerprint unlock before Home, and Turn on enables it with the vault key', async () => {
  await createVaultToTheEnd();

  expect(texts()).toContain(OFFER);
  expect(texts()).toContain(
    'Open HushVault with your fingerprint instead of typing the password.',
  );
  expect(texts()).not.toContain('vault open');

  await press('Turn on');

  expect(enableBiometricUnlock).toHaveBeenCalledWith(expect.any(Uint8Array));
  expect(texts()).toContain('vault open');
  expect(texts()).not.toContain(OFFER);
});

test('Not now opens Home without enabling anything', async () => {
  await createVaultToTheEnd();

  await press('Not now');

  expect(enableBiometricUnlock).not.toHaveBeenCalled();
  expect(texts()).toContain('vault open');
});

test('dismissing the system prompt keeps the offer on screen', async () => {
  jest.mocked(enableBiometricUnlock).mockResolvedValue(false);
  await createVaultToTheEnd();

  await press('Turn on');

  expect(texts()).toContain(OFFER);
  expect(texts()).not.toContain('vault open');

  await press('Not now');
  expect(texts()).toContain('vault open');
});

test('a failure to enable is shown and the offer stays', async () => {
  jest
    .mocked(enableBiometricUnlock)
    .mockRejectedValue(new Error('No fingerprints enrolled'));
  await createVaultToTheEnd();

  await press('Turn on');

  expect(texts()).toContain('No fingerprints enrolled');
  expect(texts()).toContain(OFFER);
});

test.each([
  ['the phone does not support fingerprints', false, false],
  ['fingerprint unlock is already on', true, true],
])('nothing is offered when %s', async (_, supported, enabled) => {
  jest.mocked(biometricsAreSupported).mockResolvedValue(supported);
  jest.mocked(biometricUnlockIsEnabled).mockResolvedValue(enabled);

  await createVaultToTheEnd();

  expect(texts()).toContain('vault open');
  expect(texts()).not.toContain(OFFER);
});

test('opening an existing vault offers it too', async () => {
  const setup = await createVault(password);
  setNextConnect({
    key: 'gdrive:1',
    type: 'gdrive',
    label: 'me@example.com',
    freeBytes: null,
  });
  seedVault('gdrive:1', JSON.stringify(setup.config));
  await start();

  await press('Open existing vault');
  await press('Connect Google Drive');
  await enter('Vault password', password);
  await press('Unlock');

  expect(texts()).toContain(OFFER);
  await press('Not now');
  expect(texts()).toContain('vault open');
});

test('unlocking with the password does not offer it', async () => {
  await lockedVault();

  await enter('Vault password', password);
  await press('Unlock');
  expect(texts()).toContain('vault open');
  expect(texts()).not.toContain(OFFER);
});

test('a recovery key unlock offers fingerprint unlock', async () => {
  const setup = await lockedVault();

  await press('Use recovery key');
  await enter('Recovery key', formatRecoveryKey(setup.recoverySecret));
  await enter('New vault password', 'another long password');
  await enter('Confirm new password', 'another long password');
  await press('Recover vault');

  expect(texts()).toContain(OFFER);
});
