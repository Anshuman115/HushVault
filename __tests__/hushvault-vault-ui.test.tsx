import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert, Image } from 'react-native';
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

jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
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
  jest.mocked(pickMedia).mockReset();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(async () => {
  await act(async () => renderers.splice(0).forEach(r => r.unmount()));
  alert.mockRestore();
});

async function renderVault() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <NavigationContext.Provider value={navigation}>
        <SafeAreaInsetsContext.Provider value={insets}>
          <VaultScreen
            onLock={jest.fn()}
            onSettings={jest.fn()}
            onOpen={jest.fn()}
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

test('deleting an item after confirmation removes it from the library', async () => {
  seedItem({ id: 'keep', name: 'keep.jpg' });
  seedItem({ id: 'gone', name: 'gone.jpg' });
  const vault = await renderVault();
  expect(visibleLabels(vault)).toHaveLength(2);
  const { renderer, goBack } = await renderDetail('gone');

  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Delete from vault' })
      .props.onPress();
  });
  const buttons = alert.mock.calls[0][2] as Array<{
    text: string;
    onPress?: () => Promise<void>;
  }>;
  await act(async () => {
    await buttons.find(button => button.text === 'Remove')?.onPress?.();
  });

  expect(goBack).toHaveBeenCalled();
  const library = await listLibrary();
  expect(library.items.map(item => item.id)).toEqual(['keep']);
  expect(library.order).toEqual(['keep']);
  await refocusScreen();
  expect(visibleLabels(vault)).toEqual(['Photo: keep.jpg']);
});
