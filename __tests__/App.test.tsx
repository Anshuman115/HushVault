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
import { WelcomeScreen } from '../src/screens/WelcomeScreen';

test('first run offers to create a vault or open an existing one', async () => {
  const onOpenExisting = jest.fn();
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = renderWithInsets(
      <WelcomeScreen
        hasVault={false}
        onOpenExisting={onOpenExisting}
        onCreate={async () => undefined}
        onUnlock={async () => undefined}
        onBiometric={async () => undefined}
        biometricAvailable={false}
      />,
    );
  });
  expect(renderer?.root.findByProps({ children: 'Create vault' })).toBeTruthy();
  ReactTestRenderer.act(() => {
    renderer?.root
      .findByProps({ accessibilityLabel: 'Open existing vault' })
      .props.onPress();
  });
  expect(onOpenExisting).toHaveBeenCalledTimes(1);
});

test('does not offer to overwrite an existing vault', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = renderWithInsets(
      <WelcomeScreen
        hasVault={true}
        onOpenExisting={jest.fn()}
        onCreate={async () => undefined}
        onUnlock={async () => undefined}
        onBiometric={async () => undefined}
        biometricAvailable={false}
      />,
    );
  });
  expect(
    renderer?.root.findAllByProps({ children: 'Create a new vault' }),
  ).toHaveLength(0);
});
