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

jest.mock('../src/domain/vaultSession', () => ({
  biometricsAreSupported: jest.fn(async () => false),
  biometricUnlockIsEnabled: jest.fn(async () => false),
  enableBiometricUnlock: jest.fn(),
  disableBiometricUnlock: jest.fn(),
}));

import { Alert, Switch } from 'react-native';
import {
  biometricsAreSupported,
  biometricUnlockIsEnabled,
  enableBiometricUnlock,
} from '../src/domain/vaultSession';
import { SettingsScreen } from '../src/screens/SettingsScreen';

const session = { vaultKey: new Uint8Array(32) } as never;
const navigation = { goBack: jest.fn(), navigate: jest.fn() } as never;

test('biometric toggle starts on when a key is stored and the hardware supports it', async () => {
  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  jest.mocked(biometricUnlockIsEnabled).mockResolvedValueOnce(true);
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
  const toggle = renderer!.root.findByType(Switch);
  expect(toggle.props.value).toBe(true);
  expect(toggle.props.disabled).toBe(false);
});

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
  expect(
    renderer.root.findAllByProps({ children: 'Recovery key' }),
  ).toHaveLength(0);
  expect(renderer.root.findByProps({ children: 'Appearance' })).toBeTruthy();
});

test('dismissing the turn-on fingerprint prompt keeps the switch off with no alert', async () => {
  jest.mocked(biometricsAreSupported).mockResolvedValueOnce(true);
  jest.mocked(enableBiometricUnlock).mockResolvedValueOnce(false);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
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
  await ReactTestRenderer.act(async () => {
    await renderer!.root.findByType(Switch).props.onValueChange(true);
  });
  expect(alert).not.toHaveBeenCalled();
  expect(renderer!.root.findByType(Switch).props.value).toBe(false);
  alert.mockRestore();
});
