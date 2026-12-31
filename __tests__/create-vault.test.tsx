import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import App from '../App';
import { saveVaultConfig } from '../src/platform/secureConfig';
import { unlockRecovery } from '../src/crypto/vault';
import { parseRecoveryKey } from '../src/crypto/recovery';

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
}));
jest.mock('../src/platform/secureConfig', () => ({
  loadVaultConfig: jest.fn().mockResolvedValue(null),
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

let renderer: ReactTestRenderer.ReactTestRenderer;

afterEach(async () => {
  await act(async () => renderer.unmount());
});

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

test('creating a vault ends on the recovery key, which is saved only after it is confirmed', async () => {
  await act(async () => {
    renderer = ReactTestRenderer.create(<App />);
  });
  await press('Create vault');
  await enter('Password', 'a long enough password');
  await enter('Confirm password', 'a long enough password');
  await press('Create vault');

  const key = (
    renderer.root.findByProps({ accessibilityLabel: 'Recovery key' }).props
      .children as string
  ).replace(/\s/g, '');
  expect(texts()).not.toContain('vault open');
  expect(saveVaultConfig).not.toHaveBeenCalled();
  expect(
    renderer.root.findByProps({ accessibilityLabel: 'Continue' }).props
      .accessibilityState.disabled,
  ).toBe(true);

  await enter('Confirm saved key', key);
  await press('Continue');

  expect(texts()).toContain('vault open');
  const saved = jest.mocked(saveVaultConfig).mock.calls[0][0];
  expect(
    await unlockRecovery(parseRecoveryKey(key), saved.recovery),
  ).toHaveLength(32);
});

test('a short or mismatched password is explained and nothing is created', async () => {
  await act(async () => {
    renderer = ReactTestRenderer.create(<App />);
  });
  await press('Create vault');

  await enter('Password', 'short');
  await press('Create vault');
  expect(texts()).toContain('Use at least 10 characters.');

  await enter('Password', 'a long enough password');
  await enter('Confirm password', 'another long password');
  await press('Create vault');
  expect(texts()).toContain('Passwords do not match.');
  expect(texts()).not.toContain('Use at least 10 characters.');
  expect(
    renderer.root.findAllByProps({ accessibilityLabel: 'Recovery key' }),
  ).toHaveLength(0);
});
