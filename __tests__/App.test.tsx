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

test('renders the first-run vault prompt', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = renderWithInsets(
      <WelcomeScreen
        hasVault={false}
        onCreate={async () => undefined}
        onUnlock={async () => undefined}
        onBiometric={async () => undefined}
      />,
    );
  });
  expect(renderer?.root.findByProps({ children: 'Get Started' })).toBeTruthy();
});

test('does not offer to overwrite an existing vault', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = renderWithInsets(
      <WelcomeScreen
        hasVault={true}
        onCreate={async () => undefined}
        onUnlock={async () => undefined}
        onBiometric={async () => undefined}
      />,
    );
  });
  expect(
    renderer?.root.findAllByProps({ children: 'Create a new vault' }),
  ).toHaveLength(0);
});
