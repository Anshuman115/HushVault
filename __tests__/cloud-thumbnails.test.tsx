import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Image, NativeModules } from 'react-native';
import { GalleryTile } from '../src/components/GalleryTile';
import { LockedContext } from '../src/components/useLocked';
import type { LibraryItem } from '../src/platform/localLibrary';
import { requestedThumbnails, resetCloud } from './support/fakeCloudVault';

jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);

const item: LibraryItem = {
  id: 'one',
  name: 'one.jpg',
  favourite: false,
  rotation: 0,
  kind: 'photo',
  mimeType: 'image/jpeg',
  size: 100,
  takenAt: '2024-01-01T00:00:00.000Z',
  fileUri: 'file:///library/media/one.jpg',
  thumbUri: null,
  state: 'cloudOnly',
  spaceLabel: 'me@example.com',
  spaceConnected: true,
};

async function render(next: LibraryItem) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <GalleryTile
        id={next.id}
        label={next.name}
        kind={next.kind}
        rotation={next.rotation}
        thumbUri={next.thumbUri}
        fetchThumb={
          !next.thumbUri && next.state === 'cloudOnly' && next.spaceConnected
        }
        durationMs={null}
        status={null}
        percent={null}
        selecting={false}
        selected={false}
        edge={100}
        onPress={jest.fn()}
        onLongPress={jest.fn()}
      />,
    );
  });
  return renderer;
}

beforeEach(() => resetCloud());

test('a Cloud only item without a thumbnail loads it as its tile appears', async () => {
  const renderer = await render(item);

  expect(requestedThumbnails()).toEqual(['one']);
  expect(renderer.root.findByType(Image).props.source).toEqual({
    uri: 'file:///library/thumbs/one.jpg',
  });
});

test('items that cannot or need not load a thumbnail make no request', async () => {
  await render({ ...item, spaceConnected: false });
  await render({ ...item, thumbUri: 'file:///library/thumbs/one.jpg' });
  await render({ ...item, state: 'onPhone' });

  expect(requestedThumbnails()).toEqual([]);
});

test('a tile that appears while the vault is locked loads its thumbnail after unlock', async () => {
  const tile = (locked: boolean) => (
    <LockedContext.Provider value={locked}>
      <GalleryTile
        id={item.id}
        label={item.name}
        kind={item.kind}
        rotation={item.rotation}
        thumbUri={null}
        fetchThumb
        durationMs={null}
        status={null}
        percent={null}
        selecting={false}
        selected={false}
        edge={100}
        onPress={jest.fn()}
        onLongPress={jest.fn()}
      />
    </LockedContext.Provider>
  );
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(tile(true));
  });
  expect(requestedThumbnails()).toEqual([]);

  await act(async () => renderer.update(tile(false)));
  expect(requestedThumbnails()).toEqual(['one']);
  expect(renderer.root.findByType(Image).props.source).toEqual({
    uri: 'file:///library/thumbs/one.jpg',
  });

  await act(async () => renderer.update(tile(true)));
  await act(async () => renderer.update(tile(false)));
  expect(requestedThumbnails()).toEqual(['one']);
});

describe('thumbnail requests to the native module', () => {
  afterEach(() => {
    delete NativeModules.CloudVault;
    jest.resetModules();
  });

  test('share one in-flight request per item and ask again after it settles', async () => {
    const loadThumbnail = jest.fn().mockResolvedValue('file:///t.jpg');
    NativeModules.CloudVault = { loadThumbnail };
    const real = jest.requireActual(
      '../src/platform/cloudVault',
    ) as typeof import('../src/platform/cloudVault');

    const [first, second, other] = await Promise.all([
      real.loadThumbnail('a'),
      real.loadThumbnail('a'),
      real.loadThumbnail('b'),
    ]);
    await real.loadThumbnail('a');

    expect([first, second, other]).toEqual(Array(3).fill('file:///t.jpg'));
    expect(loadThumbnail.mock.calls).toEqual([['a'], ['b'], ['a']]);
  });
});
