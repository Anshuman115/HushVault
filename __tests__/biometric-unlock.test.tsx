import React from 'react';
import { AppState, AppStateStatus } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import * as Keychain from 'react-native-keychain';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  biometricUnlockIsAvailable,
  enableBiometricUnlock,
  unlockWithBiometrics,
} from '../src/platform/biometrics';
import { LockedScreen } from '../src/screens/LockedScreen';

jest.mock('react-native-keychain', () => ({
  ACCESS_CONTROL: { BIOMETRY_CURRENT_SET: 'BiometryCurrentSet' },
  getSupportedBiometryType: jest.fn(),
  hasGenericPassword: jest.fn(),
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
}));

const keychain = jest.mocked(Keychain);

async function renderLocked(props: {
  onBiometric: () => Promise<void>;
  biometricAvailable: boolean;
}) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider
        value={{ top: 0, right: 0, bottom: 0, left: 0 }}
      >
        <LockedScreen onUnlock={jest.fn()} onRecovery={jest.fn()} {...props} />
      </SafeAreaInsetsContext.Provider>,
    );
  });
  return renderer;
}

test('unlock is offered only when biometrics are enrolled and a key is stored', async () => {
  keychain.getSupportedBiometryType.mockResolvedValue(
    'Fingerprint' as Keychain.BIOMETRY_TYPE,
  );
  keychain.hasGenericPassword.mockResolvedValue(false);
  expect(await biometricUnlockIsAvailable()).toBe(false);

  keychain.hasGenericPassword.mockResolvedValue(true);
  expect(await biometricUnlockIsAvailable()).toBe(true);

  keychain.getSupportedBiometryType.mockResolvedValue(null);
  expect(await biometricUnlockIsAvailable()).toBe(false);
});

test('lock screen hides the fingerprint button when biometric unlock is unavailable', async () => {
  const renderer = await renderLocked({
    onBiometric: jest.fn(),
    biometricAvailable: false,
  });
  expect(
    renderer.root.findAllByProps({
      accessibilityLabel: 'Use fingerprint',
    }),
  ).toHaveLength(0);
  expect(renderer.root.findByProps({ children: 'Unlock' })).toBeTruthy();
});

test('the fingerprint prompt opens once per lock, and only while the app is in front', async () => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
    const listener = handler as (state: AppStateStatus) => void;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as never;
  });
  const onBiometric = jest.fn().mockResolvedValue(undefined);
  const renderer = await renderLocked({
    onBiometric,
    biometricAvailable: true,
  });
  expect(onBiometric).not.toHaveBeenCalled();

  await ReactTestRenderer.act(async () =>
    listeners.forEach(listener => listener('active')),
  );
  expect(onBiometric).toHaveBeenCalledTimes(1);

  await ReactTestRenderer.act(async () => {
    listeners.forEach(listener => listener('background'));
    listeners.forEach(listener => listener('active'));
  });
  expect(onBiometric).toHaveBeenCalledTimes(1);

  await ReactTestRenderer.act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Use fingerprint' })
      .props.onPress();
  });
  expect(onBiometric).toHaveBeenCalledTimes(2);
  expect(renderer.root.findByProps({ children: 'Unlock' })).toBeTruthy();
  jest.restoreAllMocks();
});

test('lock screen shows why a biometric unlock failed', async () => {
  const renderer = await renderLocked({
    onBiometric: jest
      .fn()
      .mockRejectedValue(new Error('Key permanently invalidated')),
    biometricAvailable: true,
  });
  await ReactTestRenderer.act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Use fingerprint' })
      .props.onPress();
  });
  expect(
    renderer.root.findByProps({ children: 'Key permanently invalidated' }),
  ).toBeTruthy();
});

test('dismissing the system prompt unlocks nothing and raises no error', async () => {
  keychain.getGenericPassword.mockRejectedValue(
    new Error('code: 13, msg: Cancel'),
  );
  expect(await unlockWithBiometrics()).toBeNull();

  keychain.getGenericPassword.mockRejectedValue(
    new Error('code: 7, msg: Too many attempts'),
  );
  await expect(unlockWithBiometrics()).rejects.toThrow('Too many attempts');
});

test('dismissing the turn-on prompt leaves biometrics off and raises no error', async () => {
  keychain.setGenericPassword.mockRejectedValueOnce(
    new Error('code: 13, msg: Cancel'),
  );
  expect(await enableBiometricUnlock(new Uint8Array(32))).toBe(false);

  keychain.setGenericPassword.mockRejectedValueOnce(
    new Error('code: 7, msg: Too many attempts'),
  );
  await expect(enableBiometricUnlock(new Uint8Array(32))).rejects.toThrow(
    'Too many attempts',
  );
});

test('turning biometrics on asks for the fingerprint with its own title', async () => {
  await enableBiometricUnlock(new Uint8Array(32));
  expect(keychain.setGenericPassword).toHaveBeenCalledWith(
    'vault-key',
    expect.any(String),
    expect.objectContaining({
      authenticationPrompt: { title: 'Turn on fingerprint unlock' },
    }),
  );
});
