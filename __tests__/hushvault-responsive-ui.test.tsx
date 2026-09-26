import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../src/components/Button';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { SettingRow } from '../src/components/SettingRow';
import { VaultCard } from '../src/components/VaultCard';
import { Field } from '../src/components/Field';
import { ProviderMark } from '../src/components/ProviderMark';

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
    <WelcomeScreen
      hasVault={false}
      onCreate={jest.fn()}
      onUnlock={jest.fn()}
      onBiometric={jest.fn()}
    />,
  );
  const scroll = tree.root.findByType(ScrollView);
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
    flexGrow: 1,
    paddingTop: 24,
    paddingBottom: 32,
  });
  await act(async () => {
    tree.root.findByType(Button).props.onPress();
  });
  expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe(
    'handled',
  );
});

test('settings rows retain inner padding and shrinkable copy', async () => {
  const tree = await render(
    <SettingRow title="Cloud Backup" detail="Optional encrypted backup" />,
  );
  const styles = tree.root
    .findAllByType(View)
    .map(node => StyleSheet.flatten(node.props.style));
  expect(styles).toContainEqual(
    expect.objectContaining({ paddingHorizontal: 16, paddingVertical: 14 }),
  );
  expect(styles).toContainEqual(
    expect.objectContaining({ flex: 1, minWidth: 0 }),
  );
});

test('settings rows can hide the final divider', async () => {
  const tree = await render(
    <SettingRow title="Theme" detail="System" hideDivider />,
  );
  const styles = tree.root
    .findAllByType(View)
    .map(node => StyleSheet.flatten(node.props.style));
  expect(styles).toContainEqual(
    expect.objectContaining({ borderBottomWidth: 0 }),
  );
});

test.each([2, 3, 4, 5])(
  'partial grid rows preserve %i-column card width',
  async columns => {
    const tree = await render(
      <VaultCard
        item={
          {
            id: 'test',
            name: 'Test photo.png',
            mimeType: 'image/png',
            size: 128,
          } as never
        }
        index={0}
        columns={columns}
        onPress={jest.fn()}
      />,
    );
    const styles = tree.root
      .findAllByType(View)
      .map(node => StyleSheet.flatten(node.props.style));
    expect(styles).toContainEqual(
      expect.objectContaining({ width: `${100 / columns}%` }),
    );
  },
);

test('provider marks render for all supported remote choices', async () => {
  for (const name of [
    'Google Drive',
    'Dropbox',
    'WebDAV',
    'S3 compatible storage',
  ]) {
    const tree = await render(<ProviderMark name={name} />);
    expect(tree.toJSON()).not.toBeNull();
    expect(
      tree.root.findByProps({ accessibilityLabel: `${name} provider mark` }),
    ).toBeTruthy();
  }
});

test('connection inputs expose their labels to assistive technology', async () => {
  const tree = await render(
    <Field label="Endpoint" value="" onChangeText={jest.fn()} />,
  );
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Endpoint' }).length,
  ).toBeGreaterThan(0);
});
