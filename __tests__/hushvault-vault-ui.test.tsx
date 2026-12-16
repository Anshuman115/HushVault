import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { MediaDetailScreen } from '../src/screens/MediaDetailScreen';
import {
  listLibrary,
  resetLibrary,
  seedItem,
} from './support/fakeLocalLibrary';
import { failRemoval, resetCloud } from './support/fakeCloudVault';

jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('react-native-video', () => 'Video');

const insets = { top: 0, right: 0, bottom: 0, left: 0 };
let alert: jest.SpyInstance;
const renderers: ReactTestRenderer.ReactTestRenderer[] = [];

beforeEach(() => {
  resetLibrary();
  resetCloud();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(async () => {
  await act(async () => renderers.splice(0).forEach(r => r.unmount()));
  alert.mockRestore();
});

async function renderDetail(id: string, goBack = jest.fn()) {
  const props = {
    route: { params: { id } },
    navigation: { goBack },
  } as unknown as React.ComponentProps<typeof MediaDetailScreen>;
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider value={insets}>
        <MediaDetailScreen {...props} />
      </SafeAreaInsetsContext.Provider>,
    );
    await Promise.resolve();
  });
  renderers.push(renderer);
  return { renderer, goBack };
}

test('a photo opens from its stored file and a video plays from its stored file', async () => {
  seedItem({ id: 'p', name: 'p.jpg' });
  seedItem({
    id: 'v',
    name: 'v.mp4',
    kind: 'video',
    mimeType: 'video/mp4',
    fileUri: 'file:///library/media/v.mp4',
  });

  const photo = await renderDetail('p');
  expect(
    photo.renderer.root.findByProps({ accessibilityLabel: 'Private preview' })
      .props.source,
  ).toEqual({ uri: 'file:///library/media/p.jpg' });

  const video = await renderDetail('v');
  expect(video.renderer.root.findByType('Video' as never).props.source).toEqual(
    {
      uri: 'file:///library/media/v.mp4',
    },
  );
});

// Presses a button and confirms the alert it opens with the button named `confirmText`.
async function confirmed(
  renderer: ReactTestRenderer.ReactTestRenderer,
  label: string,
  confirmText: string,
) {
  await press(renderer, label);
  const buttons = alert.mock.calls.at(-1)![2] as Array<{
    text: string;
    onPress?: () => Promise<void>;
  }>;
  await act(async () => {
    await buttons.find(button => button.text === confirmText)?.onPress?.();
  });
}

function offered(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root
    .findAllByProps({ accessibilityRole: 'button' })
    .map(button => button.props.accessibilityLabel as string)
    .filter(label => /^(Remove|Delete) /.test(label))
    .filter((label, index, labels) => labels.indexOf(label) === index);
}

test('deleting an item after confirmation removes it from the library', async () => {
  seedItem({ id: 'keep', name: 'keep.jpg' });
  seedItem({ id: 'gone', name: 'gone.jpg' });
  const { renderer, goBack } = await renderDetail('gone');

  await press(renderer, 'Delete from both');
  expect(goBack).not.toHaveBeenCalled();
  expect((await listLibrary()).items).toHaveLength(2);
  await confirmed(renderer, 'Delete from both', 'Delete');

  expect(goBack).toHaveBeenCalled();
  const library = await listLibrary();
  expect(library.items.map(item => item.id)).toEqual(['keep']);
  expect(library.order).toEqual(['keep']);
});

function press(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  return act(async () => {
    renderer.root.findByProps({ accessibilityLabel: label }).props.onPress();
    await Promise.resolve();
  });
}

describe('removals', () => {
  test('Remove actions are offered only for Uploaded items; Delete from both always', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    seedItem({ id: 'u', name: 'u.jpg', state: 'uploaded', spaceLabel: 'me' });
    seedItem({ id: 'c', name: 'c.jpg', state: 'cloudOnly', spaceLabel: 'me' });

    expect(offered((await renderDetail('p')).renderer)).toEqual([
      'Delete from both',
    ]);
    expect(offered((await renderDetail('u')).renderer)).toEqual([
      'Remove from phone',
      'Remove from cloud',
      'Delete from both',
    ]);
    expect(offered((await renderDetail('c')).renderer)).toEqual([
      'Delete from both',
    ]);
  });

  test('Remove from phone asks first, then keeps the item as Cloud only with its thumbnail', async () => {
    seedItem({ id: 'u', name: 'u.jpg', state: 'uploaded', spaceLabel: 'me' });
    const { renderer, goBack } = await renderDetail('u');

    await press(renderer, 'Remove from phone');
    expect((await listLibrary()).items[0].state).toBe('uploaded');
    expect(goBack).not.toHaveBeenCalled();
    await confirmed(renderer, 'Remove from phone', 'Remove');

    const [item] = (await listLibrary()).items;
    expect(item.state).toBe('cloudOnly');
    expect(item.thumbUri).toBe('file:///library/thumbs/u.jpg');
    expect(goBack).toHaveBeenCalled();
  });

  test('Remove from cloud asks first, then the item is On phone and only Delete remains', async () => {
    seedItem({
      id: 'u',
      name: 'u.jpg',
      state: 'uploaded',
      spaceLabel: 'me',
      spaceConnected: true,
    });
    const { renderer, goBack } = await renderDetail('u');

    await press(renderer, 'Remove from cloud');
    expect((await listLibrary()).items[0].state).toBe('uploaded');
    await confirmed(renderer, 'Remove from cloud', 'Remove');

    expect((await listLibrary()).items[0].state).toBe('onPhone');
    expect(offered(renderer)).toEqual(['Delete from both']);
    expect(goBack).not.toHaveBeenCalled();
  });

  test('Delete from both removes an Uploaded item everywhere', async () => {
    seedItem({
      id: 'u',
      name: 'u.jpg',
      state: 'uploaded',
      spaceLabel: 'me',
      spaceConnected: true,
    });
    const { renderer, goBack } = await renderDetail('u');

    await confirmed(renderer, 'Delete from both', 'Delete');

    expect((await listLibrary()).items).toEqual([]);
    expect(goBack).toHaveBeenCalled();
  });

  test('Remove from cloud on an item whose account is not connected changes nothing and says to connect it', async () => {
    seedItem({ id: 'u', name: 'u.jpg', state: 'uploaded', spaceLabel: 'me' });
    const { renderer, goBack } = await renderDetail('u');

    await confirmed(renderer, 'Remove from cloud', 'Remove');

    expect(alert).toHaveBeenLastCalledWith(
      'Not finished',
      'Connect me to delete its cloud copy',
    );
    expect((await listLibrary()).items[0].state).toBe('uploaded');
    expect(goBack).not.toHaveBeenCalled();
  });

  test('a failed cloud delete shows its reason and leaves the item unchanged', async () => {
    seedItem({
      id: 'u',
      name: 'u.jpg',
      state: 'uploaded',
      spaceLabel: 'me',
      spaceConnected: true,
    });
    failRemoval('u', 'Drive request failed with 500');
    const { renderer, goBack } = await renderDetail('u');

    await confirmed(renderer, 'Delete from both', 'Delete');

    expect(alert).toHaveBeenLastCalledWith(
      'Not finished',
      'Drive request failed with 500',
    );
    expect((await listLibrary()).items.map(item => item.state)).toEqual([
      'uploaded',
    ]);
    expect(goBack).not.toHaveBeenCalled();
  });

  test('Delete from both on an item whose account is not connected says to connect it', async () => {
    seedItem({ id: 'u', name: 'u.jpg', state: 'uploaded', spaceLabel: 'me' });
    const { renderer, goBack } = await renderDetail('u');

    await press(renderer, 'Delete from both');

    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      'Not finished',
      'Connect me to delete its cloud copy',
    );
    expect((await listLibrary()).items).toHaveLength(1);
    expect(goBack).not.toHaveBeenCalled();
  });
});
