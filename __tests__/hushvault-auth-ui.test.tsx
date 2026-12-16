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
import { LockedScreen } from '../src/screens/LockedScreen';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';

test('welcome flow uses HushVault branding and the reference actions', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = renderWithInsets(
      <WelcomeScreen
        hasVault={false}
        onOpenExisting={jest.fn()}
        onCreate={async () => undefined}
        onUnlock={async () => undefined}
        onBiometric={async () => undefined}
        biometricAvailable={false}
      />,
    );
  });
  expect(renderer?.root.findByProps({ children: 'Vault' })).toBeTruthy();
  expect(renderer?.root.findByProps({ children: 'Create vault' })).toBeTruthy();
});

test('locked state exposes an unlock action and password fallback', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = renderWithInsets(
      <LockedScreen
        onUnlock={jest.fn()}
        onBiometric={jest.fn()}
        onRecovery={jest.fn()}
        biometricAvailable
      />,
    );
  });
  if (!renderer) throw new Error('Renderer was not created');
  expect(renderer.root.findByProps({ children: 'Vault Locked' })).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Use password instead' }),
  ).toBeTruthy();
});
