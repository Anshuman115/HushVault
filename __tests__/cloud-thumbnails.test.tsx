import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Image, NativeModules } from 'react-native';
import { GalleryTile } from '../src/components/GalleryTile';
import { LockedContext } from '../src/components/useLocked';
import type { LibraryItem } from '../src/platform/localLibrary';
import {
  cancelledThumbnails,
  requestedThumbnails,
  resetCloud,
} from './support/fakeCloudVault';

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
        badge={null}
        status={null}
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

test('a remounted tile reuses the thumbnail it already resolved', async () => {
  const first = await render(item);
  expect(requestedThumbnails()).toEqual(['one']);
  expect(first.root.findByType(Image).props.source).toEqual({
    uri: 'file:///library/thumbs/one.jpg',
  });
  await act(async () => first.unmount());

  const second = await render(item);

  expect(requestedThumbnails()).toEqual(['one']);
  expect(second.root.findByType(Image).props.source).toEqual({
    uri: 'file:///library/thumbs/one.jpg',
  });
});

test('a tile that goes away drops its queued thumbnail request', async () => {
  const tile = await render(item);
  await act(async () => tile.unmount());

  expect(cancelledThumbnails()).toContain('one');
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
        badge={null}
        status={null}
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

  test('share one in-flight request per item and reuse the resolved uri', async () => {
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
    const again = await real.loadThumbnail('a');

    expect([first, second, other, again]).toEqual(
      Array(4).fill('file:///t.jpg'),
    );
    expect(loadThumbnail.mock.calls).toEqual([['a'], ['b']]);
    expect(real.cachedThumbnail('a')).toBe('file:///t.jpg');
  });

  test('runs at most four native thumbnail loads at once', async () => {
    const resolvers = new Map<string, (uri: string) => void>();
    let active = 0;
    let most = 0;
    const loadThumbnail = jest.fn(
      (id: string) =>
        new Promise<string>(resolve => {
          active += 1;
          most = Math.max(most, active);
          resolvers.set(id, uri => {
            active -= 1;
            resolve(uri);
          });
        }),
    );
    NativeModules.CloudVault = { loadThumbnail };
    const real = jest.requireActual(
      '../src/platform/cloudVault',
    ) as typeof import('../src/platform/cloudVault');
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const requests = ids.map(id => real.loadThumbnail(id));

    expect(loadThumbnail.mock.calls.map(call => call[0])).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    for (const id of ids) {
      await new Promise(resolve => setTimeout(resolve, 0));
      resolvers.get(id)!(`file:///${id}`);
    }
    await Promise.all(requests);

    expect(loadThumbnail.mock.calls.map(call => call[0])).toEqual([
      'a',
      'b',
      'c',
      'd',
      'f',
      'e',
    ]);
    expect(most).toBe(4);
  });

  test('a queued request that is cancelled never reaches native', async () => {
    const resolvers: Array<(uri: string) => void> = [];
    const loadThumbnail = jest.fn(
      (_id: string) =>
        new Promise<string>(resolve => {
          resolvers.push(resolve);
        }),
    );
    NativeModules.CloudVault = { loadThumbnail };
    const real = jest.requireActual(
      '../src/platform/cloudVault',
    ) as typeof import('../src/platform/cloudVault');
    const requests = ['a', 'b', 'c', 'd', 'e'].map(id =>
      real.loadThumbnail(id),
    );
    const dropped = requests[4].catch(() => 'dropped');

    real.cancelThumbnail('e');
    real.cancelThumbnail('a');
    resolvers.forEach(resolve => resolve('file:///t.jpg'));
    await Promise.all(requests.slice(0, 4));

    expect(await dropped).toBe('dropped');
    expect(loadThumbnail.mock.calls.map(call => call[0])).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });
});
