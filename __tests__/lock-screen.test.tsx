import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { LockedScreen } from '../src/screens/LockedScreen';

const onUnlock = jest.fn();
const onRecovery = jest.fn();
let renderer: ReactTestRenderer.ReactTestRenderer;

beforeEach(async () => {
  onUnlock.mockReset();
  onRecovery.mockReset();
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider
        value={{ top: 0, right: 0, bottom: 0, left: 0 }}
      >
        <LockedScreen
          onUnlock={onUnlock}
          onBiometric={jest.fn()}
          onRecovery={onRecovery}
          biometricAvailable={false}
        />
      </SafeAreaInsetsContext.Provider>,
    );
  });
});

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

test('a wrong password is explained under the field and can be retried', async () => {
  onUnlock.mockRejectedValueOnce(new Error('Wrong password'));
  await enter('Vault password', 'not the password');
  await press('Unlock');
  expect(texts()).toContain('Wrong password');

  await enter('Vault password', 'the right password');
  await press('Unlock');
  expect(onUnlock).toHaveBeenLastCalledWith('the right password');
  expect(texts()).not.toContain('Wrong password');
});

test('the recovery key unlocks with a new password and the password path comes back', async () => {
  await press('Use recovery key');
  await enter('Recovery key', 'the key');
  await enter('New vault password', 'new password long');
  await enter('Confirm new password', 'another password long');
  await press('Recover vault');
  expect(texts()).toContain('New passwords do not match');
  expect(onRecovery).not.toHaveBeenCalled();

  await enter('Confirm new password', 'new password long');
  await press('Recover vault');
  expect(onRecovery).toHaveBeenCalledWith('the key', 'new password long');

  await press('Use password instead');
  expect(texts()).toContain('Vault locked');
});
