import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { VaultScreen } from '../src/screens/VaultScreen';
import { ToastProvider } from '../src/components/Toast';
import { loadLibrary } from '../src/platform/libraryStore';
import * as library from './support/fakeLocalLibrary';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => false,
}));

const navigation = {
  isFocused: () => true,
  addListener: () => () => undefined,
} as never;

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
}

test('a library that was never read shows an error and Try again loads it', async () => {
  library.resetLibrary();
  library.seedItem({ id: 'one', name: 'one.jpg' });
  jest
    .spyOn(library, 'listLibrary')
    .mockRejectedValueOnce(new Error('The library is locked'));
  await act(async () => {
    await loadLibrary();
  });
  render(
    <NavigationContext.Provider value={navigation}>
      <ToastProvider>
        <VaultScreen
          scope={{ kind: 'all' }}
          onBack={jest.fn()}
          onOpen={jest.fn()}
        />
      </ToastProvider>
    </NavigationContext.Provider>,
  );
  expect(screen.getByText('The library is locked')).toBeTruthy();

  await press('Try again');

  expect(screen.getByLabelText('Photo: one.jpg')).toBeTruthy();
});
