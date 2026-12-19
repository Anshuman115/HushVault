import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { space } from '../src/theme';

async function render(element: React.ReactElement) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <SafeAreaInsetsContext.Provider
        value={{ top: 24, bottom: 32, left: 0, right: 0 }}
      >
        {element}
      </SafeAreaInsetsContext.Provider>,
    );
  });
  return tree;
}

test('welcome and create screens scroll and preserve system bar insets', async () => {
  const tree = await render(
    <WelcomeScreen onOpenExisting={jest.fn()} onCreate={jest.fn()} />,
  );
  const scroll = tree.root.findByType(ScrollView);
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
    flexGrow: 1,
    paddingTop: 24,
    paddingBottom: 32 + space.xl,
  });
  await act(async () => {
    tree.root.findByProps({ label: 'Create vault' }).props.onPress();
  });
  expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe(
    'handled',
  );
});
