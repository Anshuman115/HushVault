import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

function renderWithInsets(element: React.ReactElement) {
  return ReactTestRenderer.create(
    <SafeAreaInsetsContext.Provider
      value={{ top: 24, right: 0, bottom: 24, left: 0 }}
    >
      {element}
    </SafeAreaInsetsContext.Provider>,
  );
}

jest.mock('../src/platform/providerConfig', () => ({
  loadProviderConfig: jest.fn(async () => ({ type: 'none' })),
  saveProviderConfig: jest.fn(),
}));
jest.mock('../src/domain/vaultSession', () => ({
  biometricUnlockIsAvailable: jest.fn(async () => false),
  enableBiometricUnlock: jest.fn(),
  disableBiometricUnlock: jest.fn(),
}));
jest.mock('../src/storage/connectors', () => ({}));
jest.mock('../src/storage/sync', () => ({ syncAllItems: jest.fn() }));

import { SettingsScreen } from '../src/screens/SettingsScreen';

const session = { vaultKey: new Uint8Array(32), repository: {} } as never;
const navigation = { goBack: jest.fn(), navigate: jest.fn() } as never;

test('settings uses HushVault security, storage, and appearance groups', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = renderWithInsets(
      <SettingsScreen
        navigation={navigation}
        route={{ key: 'Settings', name: 'Settings' }}
        session={session}
        onLock={jest.fn()}
        timeoutMs={300000}
        onTimeoutChange={jest.fn()}
      />,
    );
  });
  if (!renderer) throw new Error('Renderer was not created');
  expect(renderer.root.findByProps({ children: 'Security' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Cloud Backup' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Appearance' })).toBeTruthy();
});
