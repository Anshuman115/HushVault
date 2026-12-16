import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert, Image, Text } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { VaultScreen } from '../src/screens/VaultScreen';
import { MediaDetailScreen } from '../src/screens/MediaDetailScreen';
import { pickMedia } from '../src/platform/mediaPicker';
import {
  addSource,
  listLibrary,
  resetLibrary,
  seedItem,
} from './support/fakeLocalLibrary';
import {
  downloadingId,
  failDownload,
  failRemoval,
  finishDownload,
  finishUploads,
  resetCloud,
  seedSpace,
  setDownloadProgress,
  uploadStatus,
} from './support/fakeCloudVault';

jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);
jest.mock('../src/platform/cloudVault', () =>
  require('./support/fakeCloudVault'),
);
jest.mock('../src/platform/mediaPicker', () => ({ pickMedia: jest.fn() }));
jest.mock('react-native-video', () => 'Video');
let mockPreferencesFile: string | null = null;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => mockPreferencesFile !== null,
  readFile: async () => mockPreferencesFile,
  writeFile: async (_path: string, contents: string) => {
    mockPreferencesFile = contents;
  },
}));

const insets = { top: 0, right: 0, bottom: 0, left: 0 };
let alert: jest.SpyInstance;
const renderers: ReactTestRenderer.ReactTestRenderer[] = [];
const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
const navigation = {
  isFocused: () => true,
  addListener: (event: string, listener: () => void) => {
    listeners[event].push(listener);
    return () => {
      listeners[event].splice(listeners[event].indexOf(listener), 1);
    };
  },
} as never;

async function refocusScreen() {
  await act(async () => {
    listeners.blur.slice().forEach(listener => listener());
    listeners.focus.slice().forEach(listener => listener());
    await Promise.resolve();
  });
}

beforeEach(() => {
  mockPreferencesFile = null;
  resetLibrary();
  resetCloud();
  jest.mocked(pickMedia).mockReset();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(async () => {
  jest.useRealTimers();
  await act(async () => renderers.splice(0).forEach(r => r.unmount()));
  alert.mockRestore();
});

async function renderVault(onOpen = jest.fn()) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <NavigationContext.Provider value={navigation}>
        <SafeAreaInsetsContext.Provider value={insets}>
          <VaultScreen
            onLock={jest.fn()}
            onSettings={jest.fn()}
            onOpen={onOpen}
          />
        </SafeAreaInsetsContext.Provider>
      </NavigationContext.Provider>,
    );
    await Promise.resolve();
  });
  renderers.push(renderer);
  return renderer;
}

function visibleLabels(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root
    .findAllByProps({ accessibilityRole: 'button' })
    .map(button => button.props.accessibilityLabel as string)
    .filter(label => /^(Photo|Video): /.test(label))
    .filter((label, index, labels) => labels.indexOf(label) === index);
}

async function importPicked(
  renderer: ReactTestRenderer.ReactTestRenderer,
  uris: string[],
) {
  jest.mocked(pickMedia).mockResolvedValueOnce(uris);
  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Import Media' })
      .props.onPress();
    await Promise.resolve();
  });
}

async function arrange(
  renderer: ReactTestRenderer.ReactTestRenderer,
  text: string,
) {
  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Arrange gallery' })
      .props.onPress();
  });
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: text }).props.onPress();
    await Promise.resolve();
  });
}

function hasText(renderer: ReactTestRenderer.ReactTestRenderer, text: string) {
  return renderer.root.findAllByProps({ children: text }).length > 0;
}

test('imported items appear with thumbnails and a duplicate is reported as skipped', async () => {
  addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
  addSource('content://b', { name: 'b.mp4', kind: 'video', digest: 'db' });
  addSource('content://a-copy', {
    name: 'copy.jpg',
    kind: 'photo',
    digest: 'da',
  });
  const renderer = await renderVault();
  expect(visibleLabels(renderer)).toEqual([]);

  await importPicked(renderer, [
    'content://a',
    'content://b',
    'content://a-copy',
  ]);

  expect(visibleLabels(renderer).sort()).toEqual([
    'Photo: a.jpg',
    'Video: b.mp4',
  ]);
  expect(hasText(renderer, '2 added, 1 skipped')).toBe(true);
  const thumbs = renderer.root
    .findAllByType(Image)
    .map(image => image.props.source.uri)
    .filter(Boolean);
  expect(thumbs).toHaveLength(2);
  expect(thumbs.every((uri: string) => uri.startsWith('file:///'))).toBe(true);

  await importPicked(renderer, ['content://a']);
  expect(visibleLabels(renderer)).toHaveLength(2);
  expect(hasText(renderer, '0 added, 1 skipped')).toBe(true);
  expect((await listLibrary()).items).toHaveLength(2);

  await refocusScreen();
  expect(hasText(renderer, '0 added, 1 skipped')).toBe(false);
});

test('cancelling the picker changes nothing', async () => {
  seedItem({ id: 'one', name: 'one.jpg' });
  const renderer = await renderVault();

  await importPicked(renderer, []);

  expect(visibleLabels(renderer)).toEqual(['Photo: one.jpg']);
  expect(hasText(renderer, '0 added')).toBe(false);
  expect(alert).not.toHaveBeenCalled();
});

test('sorts by name and by date taken', async () => {
  seedItem({ id: 'b', name: 'Beta.jpg', takenAt: '2024-03-01T00:00:00.000Z' });
  seedItem({
    id: 'a',
    name: 'Gamma.jpg',
    takenAt: '2024-01-01T00:00:00.000Z',
  });
  seedItem({ id: 'c', name: 'Alpha.jpg', takenAt: '2024-02-01T00:00:00.000Z' });
  const renderer = await renderVault();

  expect(visibleLabels(renderer)).toEqual([
    'Photo: Beta.jpg',
    'Photo: Alpha.jpg',
    'Photo: Gamma.jpg',
  ]);
  await arrange(renderer, 'Oldest first');
  expect(visibleLabels(renderer)).toEqual([
    'Photo: Gamma.jpg',
    'Photo: Alpha.jpg',
    'Photo: Beta.jpg',
  ]);
  await arrange(renderer, 'Name A to Z');
  expect(visibleLabels(renderer)).toEqual([
    'Photo: Alpha.jpg',
    'Photo: Beta.jpg',
    'Photo: Gamma.jpg',
  ]);
  await arrange(renderer, 'Name Z to A');
  expect(visibleLabels(renderer)).toEqual([
    'Photo: Gamma.jpg',
    'Photo: Beta.jpg',
    'Photo: Alpha.jpg',
  ]);
});

test('custom order is saved and still applies after the screen is reopened', async () => {
  seedItem({ id: 'first', name: 'first.jpg' });
  seedItem({ id: 'second', name: 'second.jpg' });
  seedItem({ id: 'third', name: 'third.jpg' });
  let renderer = await renderVault();

  await arrange(renderer, 'Custom order');
  expect(visibleLabels(renderer)).toEqual([
    'Photo: first.jpg',
    'Photo: second.jpg',
    'Photo: third.jpg',
  ]);
  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Move third.jpg earlier' })
      .props.onPress();
    await Promise.resolve();
  });
  expect((await listLibrary()).order).toEqual(['first', 'third', 'second']);
  expect(visibleLabels(renderer)).toEqual([
    'Photo: first.jpg',
    'Photo: third.jpg',
    'Photo: second.jpg',
  ]);

  await act(async () => renderer.unmount());
  renderers.pop();
  renderer = await renderVault();
  await arrange(renderer, 'Custom order');
  expect(visibleLabels(renderer)).toEqual([
    'Photo: first.jpg',
    'Photo: third.jpg',
    'Photo: second.jpg',
  ]);
});

test('the chosen sort is restored when the screen is rendered again', async () => {
  seedItem({ id: 'b', name: 'Beta.jpg', takenAt: '2024-03-01T00:00:00.000Z' });
  seedItem({ id: 'a', name: 'Alpha.jpg', takenAt: '2024-01-01T00:00:00.000Z' });
  let renderer = await renderVault();

  await arrange(renderer, 'Name A to Z');
  await act(async () => renderer.unmount());
  renderers.pop();
  renderer = await renderVault();

  expect(visibleLabels(renderer)).toEqual([
    'Photo: Alpha.jpg',
    'Photo: Beta.jpg',
  ]);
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
  const vault = await renderVault();
  expect(visibleLabels(vault)).toHaveLength(2);
  const { renderer, goBack } = await renderDetail('gone');

  await press(renderer, 'Delete from both');
  expect(goBack).not.toHaveBeenCalled();
  expect((await listLibrary()).items).toHaveLength(2);
  await confirmed(renderer, 'Delete from both', 'Delete');

  expect(goBack).toHaveBeenCalled();
  const library = await listLibrary();
  expect(library.items.map(item => item.id)).toEqual(['keep']);
  expect(library.order).toEqual(['keep']);
  await refocusScreen();
  expect(visibleLabels(vault)).toEqual(['Photo: keep.jpg']);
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

describe('download', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    seedItem({
      id: 'c',
      name: 'c.mp4',
      kind: 'video',
      state: 'cloudOnly',
      spaceLabel: 'me@example.com',
      spaceConnected: true,
    });
  });

  test('tapping a Cloud only item shows progress and opens it once it is on the phone', async () => {
    const onOpen = jest.fn();
    const renderer = await renderVault(onOpen);
    expect(badges(renderer, 'Cloud only')).toBe(1);

    await press(renderer, 'Video: c.mp4');
    expect(hasText(renderer, 'Downloading c.mp4')).toBe(true);
    setDownloadProgress(50, 200);
    await poll();
    expect(hasText(renderer, 'Downloading c.mp4, 25%')).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
    await act(async () => finishDownload());

    expect(onOpen).toHaveBeenCalledWith('c');
    expect(badges(renderer, 'Uploaded')).toBe(1);
    expect(badges(renderer, 'Cloud only')).toBe(0);
    expect(hasText(renderer, 'Downloading c.mp4')).toBe(false);
  });

  test('a failed or cancelled download leaves the item Cloud only and tapping again works', async () => {
    const onOpen = jest.fn();
    const renderer = await renderVault(onOpen);

    await press(renderer, 'Video: c.mp4');
    await act(async () => failDownload());
    expect(badges(renderer, 'Cloud only')).toBe(1);
    expect(
      hasText(
        renderer,
        'Drive request failed with 500. Tap the item to try again.',
      ),
    ).toBe(true);

    await press(renderer, 'Video: c.mp4');
    await press(renderer, 'Cancel download');
    expect(badges(renderer, 'Cloud only')).toBe(1);
    expect(onOpen).not.toHaveBeenCalled();
    expect(hasText(renderer, 'cancelled. Tap the item to try again.')).toBe(
      false,
    );

    await press(renderer, 'Video: c.mp4');
    await act(async () => finishDownload());
    expect(onOpen).toHaveBeenCalledWith('c');
    expect(badges(renderer, 'Uploaded')).toBe(1);
  });

  test('an unknown total size shows no percent', async () => {
    const renderer = await renderVault();

    await press(renderer, 'Video: c.mp4');
    setDownloadProgress(50, -1);
    await poll();

    expect(hasText(renderer, 'Downloading c.mp4')).toBe(true);
  });

  test('locking while a download runs cancels it and never opens the item', async () => {
    const onOpen = jest.fn();
    const renderer = await renderVault(onOpen);
    await press(renderer, 'Video: c.mp4');
    expect(downloadingId()).toBe('c');

    await act(async () => renderer.unmount());
    renderers.pop();
    await act(async () => {
      await Promise.resolve();
    });

    expect(downloadingId()).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  test('a Cloud only item whose account is not connected says to connect it', async () => {
    seedItem({
      id: 'd',
      name: 'd.jpg',
      state: 'cloudOnly',
      spaceLabel: 'other@example.com',
    });
    const onOpen = jest.fn();
    const renderer = await renderVault(onOpen);

    await press(renderer, 'Photo: d.jpg');

    expect(hasText(renderer, 'Connect other@example.com to download')).toBe(
      true,
    );
    expect(hasText(renderer, 'Downloading d.jpg')).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
    expect(badges(renderer, 'Cloud only')).toBe(2);
  });
});

// The screen reads upload progress from the native job once a second.
async function poll() {
  await act(async () => {
    jest.advanceTimersByTime(1000);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

function badges(renderer: ReactTestRenderer.ReactTestRenderer, text: string) {
  return renderer.root
    .findAllByType(Text)
    .filter(node => node.props.children === text).length;
}

describe('upload', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    ['a', 'b', 'c'].forEach(id => seedItem({ id, name: `${id}.jpg` }));
  });

  test('Upload with no storage space connected says to connect one', async () => {
    const renderer = await renderVault();

    await press(renderer, 'Upload');

    expect(alert).toHaveBeenCalledWith(
      'Upload not started',
      'Connect a storage space before uploading.',
    );
    expect(badges(renderer, 'On phone')).toBe(3);
  });

  test('progress is shown and every item ends up Uploaded on its account', async () => {
    seedSpace({ label: 'me@example.com' });
    const renderer = await renderVault();
    expect(badges(renderer, 'On phone')).toBe(3);

    await press(renderer, 'Upload');
    expect(hasText(renderer, 'Uploading 1 of 3')).toBe(true);
    finishUploads(1);
    await poll();
    expect(hasText(renderer, 'Uploading 2 of 3')).toBe(true);
    finishUploads();
    await poll();

    expect(badges(renderer, 'Uploaded')).toBe(3);
    expect(badges(renderer, 'On phone')).toBe(0);
    expect(hasText(renderer, '3 uploaded')).toBe(true);
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: 'Upload' }),
    ).toEqual([]);
  });

  test('Upload sends every On phone item and leaves Uploaded items out', async () => {
    seedSpace({ label: 'me@example.com' });
    seedItem({
      id: 'done',
      name: 'done.jpg',
      state: 'uploaded',
      spaceLabel: 'me@example.com',
    });
    const renderer = await renderVault();

    await press(renderer, 'Upload');

    expect((await uploadStatus()).runIds).toEqual(['a', 'b', 'c']);
  });

  test('cancelling keeps finished items Uploaded and Upload resumes the rest', async () => {
    seedSpace({ label: 'me@example.com' });
    const renderer = await renderVault();
    await press(renderer, 'Upload');
    finishUploads(1);

    await press(renderer, 'Cancel upload');
    await poll();

    expect(badges(renderer, 'Uploaded')).toBe(1);
    expect(badges(renderer, 'On phone')).toBe(2);
    expect(hasText(renderer, '1 uploaded. Upload cancelled')).toBe(true);

    await press(renderer, 'Upload');
    finishUploads();
    await poll();
    expect(badges(renderer, 'Uploaded')).toBe(3);
  });

  test('a run that ended while the screen was gone is summarised once on the next focus', async () => {
    seedSpace({ label: 'me@example.com' });
    const first = await renderVault();
    await press(first, 'Upload');
    await act(async () => first.unmount());
    renderers.pop();
    finishUploads(2, { running: false, noRoom: ['c.jpg'] });

    const renderer = await renderVault();
    const summary = '2 uploaded. No storage space has room for c.jpg';
    expect(hasText(renderer, summary)).toBe(true);

    await refocusScreen();
    expect(hasText(renderer, summary)).toBe(false);
  });

  test('an item no space has room for is named and stays On phone', async () => {
    seedSpace({ label: 'me@example.com' });
    const renderer = await renderVault();
    await press(renderer, 'Upload');

    finishUploads(2, { running: false, noRoom: ['c.jpg'] });
    await poll();

    expect(hasText(renderer, 'No storage space has room for c.jpg')).toBe(
      false,
    );
    expect(
      hasText(renderer, '2 uploaded. No storage space has room for c.jpg'),
    ).toBe(true);
    expect(badges(renderer, 'On phone')).toBe(1);
  });
});
