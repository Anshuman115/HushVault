import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

jest.mock('../src/platform/providerConfig', () => ({
  loadProviderConfig: jest.fn(async () => ({ type: 'none' })),
  saveProviderConfig: jest.fn(),
}));
jest.mock('../src/auth/providerAuth', () => ({
  connectOAuthProvider: jest.fn(),
  disconnectProvider: jest.fn(),
  getPendingGoogleRevoke: jest.fn(async () => ({
    provider: 'google-drive',
    accountId: 'account-a',
    accountName: 'person@example.com',
  })),
  retryPendingGoogleRevoke: jest.fn(async () => true),
}));

import { ProviderSetupScreen } from '../src/screens/ProviderSetupScreen';

function renderProviderSetup() {
  return ReactTestRenderer.create(
    <SafeAreaInsetsContext.Provider
      value={{ top: 24, right: 0, bottom: 24, left: 0 }}
    >
      <ProviderSetupScreen
        navigation={{ goBack: jest.fn() } as never}
        route={{ key: 'ProviderSetup', name: 'ProviderSetup' }}
        session={{ vaultKey: new Uint8Array(32), repository: {} } as never}
        onLock={jest.fn()}
      />
    </SafeAreaInsetsContext.Provider>,
  );
}

test('shows consumer sign-in cards without raw access-token fields', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = renderProviderSetup();
  });
  if (!renderer) throw new Error('Renderer was not created');
  expect(
    renderer.root.findByProps({ children: 'Continue with Google' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Continue with Dropbox' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Continue with OneDrive' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Continue with Box' }),
  ).toBeTruthy();
  expect(renderer.root.findAllByProps({ label: 'Access token' })).toHaveLength(
    0,
  );
});

test('shows S3 service choices and keeps on-device storage visible', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = renderProviderSetup();
  });
  if (!renderer) throw new Error('Renderer was not created');
  expect(
    renderer.root.findByProps({ children: 'On device only' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ children: 'Encrypted folder export' }),
  ).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Cloudflare R2' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Backblaze B2' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Wasabi' })).toBeTruthy();
});

test('shows local disconnect state with a retry action for pending Google revoke', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = renderProviderSetup();
  });
  if (!renderer) throw new Error('Renderer was not created');
  expect(
    renderer.root.findByProps({ children: 'Disconnected locally' }),
  ).toBeTruthy();
  expect(
    renderer.root.findByProps({ label: 'Retry remote revoke' }),
  ).toBeTruthy();
});
