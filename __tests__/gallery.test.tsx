import React from 'react';
import {
  BackHandler,
  DeviceEventEmitter,
  Dimensions,
  FlatList,
  RefreshControl,
  StyleSheet,
  Vibration,
} from 'react-native';
import {
  GestureDetector,
  LegacyPanGesture,
  LegacyPinchGesture,
  State,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  fireGestureHandler,
} from 'react-native-gesture-handler/jest-utils';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import type { GalleryScope } from '../src/domain/galleryView';
import type { RemovalResult } from '../src/domain/removalResult';
import { VaultScreen } from '../src/screens/VaultScreen';
import { ToastProvider } from '../src/components/Toast';
import { loadLibrary } from '../src/platform/libraryStore';
import { pickMedia } from '../src/platform/mediaPicker';
import { loadPreferences } from '../src/platform/preferences';
import * as cloud from './support/fakeCloudVault';
import * as library from './support/fakeLocalLibrary';
import {
  addMediaStoreOriginal,
  addSource,
  declineDeleteRequests,
  deleteRequestsMade,
  listLibrary,
  resetLibrary,
  seedFolder,
  seedItem,
} from './support/fakeLocalLibrary';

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
// Every render of a tile calls this hook once, so the counts are the tile renders.
const mockTileRenders = new Map<string, number>();
jest.mock('../src/components/useThumbnailUri', () => {
  const actual = jest.requireActual('../src/components/useThumbnailUri');
  return {
    ...actual,
    useThumbnailUri: (id: string, ...rest: unknown[]) => {
      mockTileRenders.set(id, (mockTileRenders.get(id) ?? 0) + 1);
      return actual.useThumbnailUri(id, ...rest);
    },
  };
});
let mockPreferencesFile: string | null = null;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => mockPreferencesFile !== null,
  readFile: async () => mockPreferencesFile,
  writeFile: async (_path: string, contents: string) => {
    mockPreferencesFile = contents;
  },
}));

const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
const navigate = jest.fn();
const navigation = {
  navigate,
  isFocused: () => true,
  addListener: (event: string, listener: () => void) => {
    listeners[event].push(listener);
    return () => {
      listeners[event].splice(listeners[event].indexOf(listener), 1);
    };
  },
} as never;

const onBack = jest.fn();
let hardwareBack: jest.SpyInstance;
const connected = {
  state: 'uploaded',
  spaceLabel: 'me',
  spaceConnected: true,
} as const;

beforeEach(() => {
  mockPreferencesFile = null;
  resetLibrary();
  cloud.resetCloud();
  jest.mocked(pickMedia).mockReset();
  hardwareBack = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
});

afterEach(() => {
  jest.useRealTimers();
  hardwareBack.mockRestore();
});

async function renderGallery(
  onOpen = jest.fn(),
  scope: GalleryScope = { kind: 'all' },
) {
  await act(async () => {
    await Promise.all([loadPreferences(), loadLibrary()]);
  });
  render(
    <NavigationContext.Provider value={navigation}>
      <ToastProvider>
        <VaultScreen scope={scope} onBack={onBack} onOpen={onOpen} />
      </ToastProvider>
    </NavigationContext.Provider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  return { onOpen };
}

async function refocus() {
  await act(async () => {
    listeners.blur.slice().forEach(listener => listener());
    listeners.focus.slice().forEach(listener => listener());
    await Promise.resolve();
  });
}

function tiles() {
  return screen
    .queryAllByLabelText(/^(Photo|Video|Document): /)
    .map(tile => tile.props.accessibilityLabel as string);
}

async function press(label: string | RegExp) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
}

async function pressText(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
}

async function filterBy(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByRole('radio', { name: label }));
  });
}

async function longPress(label: string) {
  await act(async () => {
    fireEvent(screen.getByLabelText(label), 'longPress');
  });
}

function gridGestures() {
  const { gestures } = screen.UNSAFE_getByType(GestureDetector).props
    .gesture as unknown as {
    gestures: [LegacyPinchGesture, LegacyPanGesture, LegacyPanGesture];
  };
  return { pinch: gestures[0], pan: gestures[1], reorder: gestures[2] };
}

async function pinchBy(scale: number) {
  await act(async () => {
    fireGestureHandler<LegacyPinchGesture>(gridGestures().pinch, [
      { state: State.BEGAN, scale: 1 },
      { state: State.ACTIVE, scale: 1 },
      { scale },
      { state: State.END, scale },
    ]);
  });
}

async function dragAcross(points: Array<[number, number]>) {
  await act(async () => {
    fireGestureHandler<LegacyPanGesture>(gridGestures().pan, [
      { state: State.BEGAN, x: points[0][0], y: points[0][1] },
      { state: State.ACTIVE, x: points[0][0], y: points[0][1] },
      ...points.slice(1).map(([x, y]) => ({ x, y })),
      { state: State.END },
    ]);
  });
}

async function dragTile(points: Array<[number, number]>) {
  await act(async () => {
    fireGestureHandler<LegacyPanGesture>(gridGestures().reorder, [
      { state: State.BEGAN, x: points[0][0], y: points[0][1] },
      { state: State.ACTIVE, x: points[0][0], y: points[0][1] },
      ...points.slice(1).map(([x, y]) => ({ x, y })),
      { state: State.END },
    ]);
  });
}

function tileEdge(id = 'p1') {
  return StyleSheet.flatten(
    screen.getByLabelText(`Photo: ${id}.jpg`).props.style,
  ).width as number;
}

async function arrange(option: string) {
  await press('Arrange');
  await act(async () => {
    fireEvent.press(screen.getByText(option));
  });
}

function actionBar(label: string) {
  return screen.getByRole('button', { name: label });
}

function isDisabled(label: string) {
  return actionBar(label).props.accessibilityState.disabled;
}

async function states() {
  return Object.fromEntries(
    (await listLibrary()).items.map(item => [item.id, item.state]),
  );
}

describe('adding media', () => {
  test('imported items appear as thumbnails and a duplicate is reported as skipped', async () => {
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
    addSource('content://b', { name: 'b.mp4', kind: 'video', digest: 'db' });
    addSource('content://a-copy', {
      name: 'copy.jpg',
      kind: 'photo',
      digest: 'da',
    });
    await renderGallery();
    expect(tiles()).toEqual([]);

    jest
      .mocked(pickMedia)
      .mockResolvedValueOnce([
        'content://a',
        'content://b',
        'content://a-copy',
      ]);
    await press('Add media');

    expect(tiles().sort()).toEqual(['Photo: a.jpg', 'Video: b.mp4']);
    expect(screen.getByText('2 added, 1 skipped')).toBeTruthy();
  });

  describe('deleting the originals', () => {
    beforeEach(async () => {
      addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
      addSource('content://b', { name: 'b.mp4', kind: 'video', digest: 'db' });
      jest
        .mocked(pickMedia)
        .mockResolvedValueOnce(['content://a', 'content://b']);
      await renderGallery();
      await press('Add media');
    });

    test('an import offers to delete the originals and Keep deletes nothing', async () => {
      expect(
        screen.getByText('Delete 2 originals from your phone?'),
      ).toBeTruthy();

      await press('Keep');

      expect(deleteRequestsMade()).toEqual([]);
      expect(
        screen.queryByText('Delete 2 originals from your phone?'),
      ).toBeNull();
    });

    test('Delete makes one request and reports the originals that could not be mapped', async () => {
      addMediaStoreOriginal('content://a');

      await press('Delete');

      expect(deleteRequestsMade()).toEqual([['content://a', 'content://b']]);
      expect(
        screen.getByText('1 original deleted, 1 not deleted'),
      ).toBeTruthy();
    });

    test('declining the Android confirmation keeps the originals', async () => {
      addMediaStoreOriginal('content://a');
      declineDeleteRequests();

      await press('Delete');

      expect(screen.getByText('Originals kept')).toBeTruthy();
    });
  });

  test('only the files that are in the vault are offered for deletion', async () => {
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
    addSource('content://b', { name: 'b.mp4', kind: 'video', digest: 'db' });
    addMediaStoreOriginal('content://a');
    addMediaStoreOriginal('content://b');
    addMediaStoreOriginal('content://unreadable');
    jest
      .mocked(pickMedia)
      .mockResolvedValueOnce([
        'content://a',
        'content://unreadable',
        'content://b',
      ]);
    await renderGallery();
    await press('Add media');

    expect(
      screen.getByText('Delete 2 originals from your phone?'),
    ).toBeTruthy();

    await press('Delete');

    expect(deleteRequestsMade()).toEqual([['content://a', 'content://b']]);
  });

  test('files already in the vault are offered too, and so is every file of a large first import', async () => {
    const uris = Array.from(
      { length: 74 },
      (_, index) => `content://f${index}`,
    );
    uris.forEach((uri, index) =>
      addSource(uri, { name: `f${index}.jpg`, kind: 'photo', digest: uri }),
    );
    jest
      .mocked(pickMedia)
      .mockResolvedValueOnce(uris)
      .mockResolvedValueOnce(uris);
    await renderGallery();
    await press('Add media');

    expect(screen.getByText('74 added')).toBeTruthy();
    expect(
      screen.getByText('Delete 74 originals from your phone?'),
    ).toBeTruthy();

    await press('Keep');
    await press('Add media');

    expect(screen.getByText('0 added, 74 skipped')).toBeTruthy();
    expect(
      screen.getByText('Delete 74 originals from your phone?'),
    ).toBeTruthy();
  });

  test('nothing is offered when the import added nothing', async () => {
    jest.mocked(pickMedia).mockResolvedValueOnce(['content://missing']);
    await renderGallery();
    await press('Add media');

    expect(screen.getByText('0 added, 1 skipped')).toBeTruthy();
    expect(screen.queryByText(/from your phone\?/)).toBeNull();
  });

  test('cancelling the picker changes nothing', async () => {
    seedItem({ id: 'one', name: 'one.jpg' });
    await renderGallery();

    jest.mocked(pickMedia).mockResolvedValueOnce([]);
    await press('Add media');

    expect(tiles()).toEqual(['Photo: one.jpg']);
    expect(screen.queryByText(/added/)).toBeNull();
  });
});

describe('grid size', () => {
  beforeEach(() => {
    seedItem({ id: 'p1', name: 'p1.jpg' });
    seedItem({ id: 'p2', name: 'p2.jpg' });
  });

  async function savedColumns() {
    return JSON.parse(mockPreferencesFile!).galleryColumns;
  }

  test('pinching steps one column at a time between 3 and 5 and is remembered', async () => {
    await renderGallery();
    const original = tileEdge();

    await pinchBy(1.3);
    expect(tileEdge()).toBe(original);
    expect(mockPreferencesFile).toBeNull();

    await pinchBy(1.05);
    expect(tileEdge()).toBe(original);

    await pinchBy(0.7);
    await waitFor(async () => expect(await savedColumns()).toBe(4));
    expect(tileEdge()).toBeLessThan(original);
    const four = tileEdge();

    await pinchBy(0.7);
    await waitFor(async () => expect(await savedColumns()).toBe(5));
    expect(tileEdge()).toBeLessThan(four);
    const five = tileEdge();
    await pinchBy(0.7);
    expect(tileEdge()).toBe(five);

    await pinchBy(1.3);
    await waitFor(async () => expect(await savedColumns()).toBe(4));
    expect(tileEdge()).toBe(four);
  });

  test('a pinch keeps the item at the top of the view in view', async () => {
    for (let i = 3; i <= 40; i += 1)
      seedItem({ id: `p${i}`, name: `p${i}.jpg` });
    const scrollToIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    await renderGallery();
    // Scrolled down: the item at index 30 is the first in view.
    act(() =>
      screen.UNSAFE_getByType(FlatList).props.onViewableItemsChanged({
        viewableItems: [{ index: 30 }, { index: 31 }, { index: 32 }],
      }),
    );

    await pinchBy(0.7);
    await pinchBy(0.7);

    // FlatList scrolls by row: item 30 is in row 7 with four columns and row 6 with five.
    expect(scrollToIndex.mock.calls).toEqual([
      [{ index: 7, animated: false }],
      [{ index: 6, animated: false }],
    ]);
    scrollToIndex.mockRestore();
  });

  test('the saved column count applies to every gallery and a pinch keeps the selection', async () => {
    seedFolder('f', 'Trip', ['p1', 'p2']);
    mockPreferencesFile = JSON.stringify({ galleryColumns: 4 });
    await renderGallery(jest.fn(), { kind: 'folder', id: 'f' });
    const four = tileEdge();
    expect(four).toBeLessThan(
      Math.floor((Dimensions.get('window').width - 4) / 3),
    );

    await longPress('Photo: p1.jpg');
    await pinchBy(1.3);

    expect(tileEdge()).toBeGreaterThan(four);
    expect(screen.getByText('1 selected · 1 KB')).toBeTruthy();
  });
});

describe('first frame', () => {
  test('the saved sort and columns apply before anything is read again', async () => {
    seedItem({ id: 'a', name: 'a.jpg', takenAt: '2024-02-01T00:00:00.000Z' });
    seedItem({ id: 'b', name: 'b.jpg', takenAt: '2024-01-01T00:00:00.000Z' });
    mockPreferencesFile = JSON.stringify({
      galleryColumns: 5,
      galleryViews: { all: { type: 'all', state: 'any', sort: 'date-asc' } },
    });
    await act(async () => {
      await Promise.all([loadPreferences(), loadLibrary()]);
    });
    mockPreferencesFile = null;
    const view = render(
      <NavigationContext.Provider value={navigation}>
        <ToastProvider>
          <VaultScreen
            scope={{ kind: 'all' }}
            onBack={onBack}
            onOpen={jest.fn()}
          />
        </ToastProvider>
      </NavigationContext.Provider>,
    );

    expect(tiles()).toEqual(['Photo: b.jpg', 'Photo: a.jpg']);
    expect(tileEdge('a')).toBeLessThan(
      Math.floor((Dimensions.get('window').width - 4) / 4),
    );
    view.unmount();
  });

  test('the pull to refresh spinner shows only while a pull runs', async () => {
    seedItem({ id: 'p1', name: 'p1.jpg' });
    await renderGallery();
    const refreshing = () =>
      screen.UNSAFE_getByType(RefreshControl).props.refreshing;
    expect(refreshing()).toBe(false);
    await refocus();
    expect(refreshing()).toBe(false);

    let finish!: () => void;
    jest.spyOn(library, 'listLibrary').mockReturnValueOnce(
      new Promise(resolve => {
        finish = () => resolve(listLibrary());
      }),
    );
    await act(async () => {
      screen.UNSAFE_getByType(RefreshControl).props.onRefresh();
    });
    expect(refreshing()).toBe(true);
    await act(async () => finish());
    expect(refreshing()).toBe(false);
  });

  test('a failed pull to refresh keeps the loaded grid and shows the reason in a toast', async () => {
    seedItem({ id: 'p1', name: 'p1.jpg' });
    await renderGallery();
    jest
      .spyOn(library, 'listLibrary')
      .mockRejectedValueOnce(new Error('The library is locked'));

    await act(async () => {
      await screen.UNSAFE_getByType(RefreshControl).props.onRefresh();
    });

    expect(screen.getByLabelText('Photo: p1.jpg')).toBeTruthy();
    expect(screen.getByText('The library is locked')).toBeTruthy();
  });
});

describe('layout', () => {
  test('tiles show no names and videos show their length', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    seedItem({ id: 'v', name: 'v.mp4', kind: 'video', durationMs: 75_000 });
    await renderGallery();

    expect(screen.queryByText('p.jpg')).toBeNull();
    expect(screen.queryByText('v.mp4')).toBeNull();
    expect(screen.getByText('1:15')).toBeTruthy();
  });

  test('a PDF shows a PDF badge and the Documents filter lists only PDFs', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    seedItem({
      id: 'd',
      name: 'd.pdf',
      kind: 'document',
      mimeType: 'application/pdf',
    });
    await renderGallery();

    expect(screen.getByText('PDF')).toBeTruthy();
    await filterBy('Documents');
    expect(tiles()).toEqual(['Document: d.pdf']);
  });

  test.each([
    [360, 3, 118],
    [360, 4, 88],
    [720, 5, 142],
  ])(
    'a %idp wide window with %i saved columns lays tiles out in square columns',
    async (width, columns, edge) => {
      const original = Dimensions.get('window');
      act(() => Dimensions.set({ window: { ...original, width } }));
      mockPreferencesFile = JSON.stringify({ galleryColumns: columns });
      seedItem({ id: 'p', name: 'p.jpg' });
      await renderGallery();
      const tile = StyleSheet.flatten(
        screen.getByLabelText('Photo: p.jpg').props.style,
      );
      act(() => Dimensions.set({ window: original }));

      expect(tile).toMatchObject({ width: edge, height: edge });
    },
  );

  test('an empty vault offers to add media and a filter with no matches says so', async () => {
    await renderGallery();
    expect(screen.getByText('No photos, videos or PDFs yet')).toBeTruthy();

    jest.mocked(pickMedia).mockResolvedValueOnce(['content://a']);
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'da' });
    await press('Add photos, videos and PDFs');
    expect(tiles()).toEqual(['Photo: a.jpg']);

    await filterBy('Videos');
    expect(screen.getByText('No videos')).toBeTruthy();
    await filterBy('Photos');
    expect(tiles()).toEqual(['Photo: a.jpg']);
  });
});

describe('arranging', () => {
  test('sorts by name and by date taken', async () => {
    seedItem({
      id: 'b',
      name: 'Beta.jpg',
      takenAt: '2024-03-01T00:00:00.000Z',
    });
    seedItem({
      id: 'a',
      name: 'Gamma.jpg',
      takenAt: '2024-01-01T00:00:00.000Z',
    });
    seedItem({
      id: 'c',
      name: 'Alpha.jpg',
      takenAt: '2024-02-01T00:00:00.000Z',
    });
    await renderGallery();
    expect(tiles()).toEqual([
      'Photo: Beta.jpg',
      'Photo: Alpha.jpg',
      'Photo: Gamma.jpg',
    ]);

    await arrange('Oldest first');
    expect(tiles()).toEqual([
      'Photo: Gamma.jpg',
      'Photo: Alpha.jpg',
      'Photo: Beta.jpg',
    ]);
    await arrange('Name A to Z');
    expect(tiles()).toEqual([
      'Photo: Alpha.jpg',
      'Photo: Beta.jpg',
      'Photo: Gamma.jpg',
    ]);
    await arrange('Name Z to A');
    expect(tiles()).toEqual([
      'Photo: Gamma.jpg',
      'Photo: Beta.jpg',
      'Photo: Alpha.jpg',
    ]);
  });

  test('the reorder hint shows only while the sort is Custom', async () => {
    await renderGallery();
    expect(screen.queryByText('Hold and drag to reorder')).toBeNull();

    await arrange('Custom');
    expect(screen.getByText('Hold and drag to reorder')).toBeTruthy();

    await arrange('Name A to Z');
    expect(screen.queryByText('Hold and drag to reorder')).toBeNull();
  });

  test('custom order is saved and still applies after the screen is reopened', async () => {
    seedItem({ id: 'first', name: 'first.jpg' });
    seedItem({ id: 'second', name: 'second.jpg' });
    seedItem({ id: 'third', name: 'third.jpg' });
    await renderGallery();
    await arrange('Custom');
    const stride = tileEdge('first') + 2;

    await dragTile([
      [2 * stride + 5, 5],
      [stride + 5, 5],
    ]);
    expect((await listLibrary()).order).toEqual(['first', 'third', 'second']);
    expect(tiles()).toEqual([
      'Photo: first.jpg',
      'Photo: third.jpg',
      'Photo: second.jpg',
    ]);

    screen.unmount();
    await renderGallery();
    expect(tiles()).toEqual([
      'Photo: first.jpg',
      'Photo: third.jpg',
      'Photo: second.jpg',
    ]);
  });

  test('the Custom order panel is gone: tiles are moved by dragging', async () => {
    seedItem({ id: 'first', name: 'first.jpg' });
    seedItem({ id: 'second', name: 'second.jpg' });
    await renderGallery();
    await arrange('Custom');

    expect(screen.queryByText('Custom order')).toBeNull();
    expect(screen.queryByLabelText('Move second.jpg earlier')).toBeNull();
  });

  test('a drop saves the order once, wherever the finger went on the way, and a drop on the start saves nothing', async () => {
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      seedItem({ id: name, name: `${name}.jpg` });
    }
    await renderGallery();
    await arrange('Custom');
    jest.mocked(Vibration.vibrate).mockClear();
    const save = jest.spyOn(library, 'setLibraryOrder');
    const stride = tileEdge('a') + 2;
    const at = (column: number, row: number): [number, number] => [
      column * stride + 5,
      row * stride + 5,
    ];

    // Rows are a b c / d e f / g.
    await dragTile([at(0, 0), at(2, 0), at(1, 1), at(2, 2), at(1, 1)]);

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(['b', 'c', 'd', 'e', 'a', 'f', 'g']);
    expect(Vibration.vibrate).toHaveBeenCalledTimes(2);

    await dragTile([at(1, 0), at(1, 1), at(1, 0)]);
    await dragTile([at(0, 2), at(2, 2)]);
    expect(save).toHaveBeenCalledTimes(1);
    save.mockRestore();
  });

  test('a tile dropped below the last row goes to the end', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    seedItem({ id: 'c', name: 'c.jpg' });
    await renderGallery();
    await arrange('Custom');
    const stride = tileEdge('a') + 2;

    await dragTile([
      [5, 5],
      [5, 6 * stride],
    ]);

    expect((await listLibrary()).order).toEqual(['b', 'c', 'a']);
  });

  test('dragging in a filtered gallery keeps hidden items in their places', async () => {
    seedItem({ id: 'a1', name: 'a1.jpg' });
    seedItem({ id: 'b1', name: 'b1.mp4', kind: 'video' });
    seedItem({ id: 'c1', name: 'c1.jpg' });
    await renderGallery();
    await arrange('Custom');
    await filterBy('Photos');
    const stride = tileEdge('a1') + 2;

    await dragTile([
      [5, 5],
      [stride + 5, 5],
    ]);

    expect((await listLibrary()).order).toEqual(['c1', 'b1', 'a1']);
  });

  test('holding the finger near the bottom edge scrolls the grid, and the target follows', async () => {
    jest.useFakeTimers();
    for (let n = 10; n < 40; n++) {
      seedItem({ id: `i${n}`, name: `i${n}.jpg` });
    }
    await renderGallery();
    await arrange('Custom');
    const list = screen.UNSAFE_getByType(FlatList);
    const scrollTo = jest.spyOn(list.instance as FlatList, 'scrollToOffset');
    const stride = tileEdge('i10') + 2;
    await act(async () => {
      fireEvent(list.parent!, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 600 } },
      });
      list.props.onContentSizeChange(360, 10 * stride);
    });

    const pan = createGestureController(gridGestures().reorder);
    await act(async () => {
      pan.begin({ x: 5, y: 590 });
      pan.activate({ x: 5, y: 590 });
    });
    await act(async () => {
      jest.advanceTimersByTime(160);
    });
    expect(scrollTo).toHaveBeenCalled();
    const offset = scrollTo.mock.calls.at(-1)![0].offset;
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThanOrEqual(10 * stride - 600);

    await act(async () => pan.end({ x: 5, y: 590 }));
    scrollTo.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(160);
    });
    expect(scrollTo).not.toHaveBeenCalled();
    // The tile picked at the finger lands where the finger is over the scrolled grid.
    const picked = Math.floor(590 / stride) * 3;
    const dropped = Math.floor((590 + offset) / stride) * 3;
    expect(dropped).toBeGreaterThan(picked);
    const order = (await listLibrary()).order;
    expect(order.indexOf(`i${10 + picked}`)).toBe(dropped);
  });

  test('a long press that is not moved selects the tile when it lifts', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    await renderGallery();
    await arrange('Custom');
    jest.mocked(Vibration.vibrate).mockClear();
    const stride = tileEdge('a') + 2;

    await longPress('Photo: b.jpg');
    expect(screen.queryByText(/selected/)).toBeNull();
    await dragTile([[stride + 5, 5]]);

    expect(screen.getByText('1 selected · 1 KB')).toBeTruthy();
    expect((await listLibrary()).order).toEqual(['a', 'b']);
  });

  test('in Custom order a drag does not select tiles', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    seedItem({ id: 'c', name: 'c.jpg' });
    await renderGallery();
    await arrange('Custom');
    const stride = tileEdge('a') + 2;

    await dragTile([
      [5, 5],
      [stride + 5, 5],
      [2 * stride + 5, 5],
    ]);

    expect(screen.queryByText(/selected/)).toBeNull();
  });

  test('choosing Custom with no custom order saved starts from the order on screen, once', async () => {
    seedItem({ id: 'a', name: 'a.jpg', takenAt: '2024-01-01T00:00:00Z' });
    seedItem({ id: 'b', name: 'b.jpg', takenAt: '2024-03-01T00:00:00Z' });
    seedItem({ id: 'c', name: 'c.jpg', takenAt: '2024-02-01T00:00:00Z' });
    await renderGallery();
    const save = jest.spyOn(library, 'setLibraryOrder');

    await arrange('Custom');
    expect(save).toHaveBeenCalledTimes(1);
    expect((await listLibrary()).order).toEqual(['b', 'c', 'a']);
    expect(tiles()).toEqual(['Photo: b.jpg', 'Photo: c.jpg', 'Photo: a.jpg']);

    await arrange('Oldest first');
    await arrange('Custom');
    expect(save).toHaveBeenCalledTimes(1);
    expect(tiles()).toEqual(['Photo: b.jpg', 'Photo: c.jpg', 'Photo: a.jpg']);
    save.mockRestore();
  });

  describe('Reset order', () => {
    beforeEach(async () => {
      seedItem({ id: 'a', name: 'b.jpg', takenAt: '2024-01-01T00:00:00Z' });
      seedItem({ id: 'b', name: 'a.jpg', takenAt: '2024-03-01T00:00:00Z' });
      seedItem({ id: 'c', name: 'c.jpg', takenAt: '2024-02-01T00:00:00Z' });
      await renderGallery();
    });

    async function reset(choice: string) {
      await press('Reset');
      await pressText(choice);
    }

    // The Reset button beside the hint stays on screen under the dialog.
    async function confirmReset() {
      await act(async () => {
        fireEvent.press(screen.getAllByText('Reset').at(-1)!);
      });
    }

    test('is a button beside the hint, only while the sort is Custom', async () => {
      expect(screen.queryByLabelText('Reset')).toBeNull();
      await arrange('Custom');
      expect(screen.getByLabelText('Reset')).toBeTruthy();
      await press('Arrange');
      expect(screen.queryByText('Reset order')).toBeNull();
    });

    test('the reset sheet lists every sort except Custom', async () => {
      await arrange('Custom');
      await press('Reset');
      expect(screen.getByText('Reset custom order to')).toBeTruthy();
      for (const label of [
        'Newest first',
        'Oldest first',
        'Name A to Z',
        'Name Z to A',
        'Largest first',
        'Smallest first',
        'Longest first',
        'Shortest first',
      ]) {
        expect(screen.getByText(label)).toBeTruthy();
      }
    });

    test('Oldest first saves that order once after the confirmation', async () => {
      await arrange('Custom');
      const save = jest.spyOn(library, 'setLibraryOrder');

      await reset('Oldest first');
      expect(save).not.toHaveBeenCalled();
      await confirmReset();
      expect(save).toHaveBeenCalledTimes(1);
      expect((await listLibrary()).order).toEqual(['a', 'c', 'b']);
      save.mockRestore();
    });

    test('Newest first and Name A to Z save that order once after the confirmation', async () => {
      await arrange('Custom');
      const save = jest.spyOn(library, 'setLibraryOrder');

      await reset('Name A to Z');
      expect(screen.getByText('Reset the custom order?')).toBeTruthy();
      expect(save).not.toHaveBeenCalled();
      await confirmReset();
      expect(save).toHaveBeenCalledTimes(1);
      expect((await listLibrary()).order).toEqual(['b', 'a', 'c']);

      await reset('Newest first');
      await confirmReset();
      expect(save).toHaveBeenCalledTimes(2);
      expect((await listLibrary()).order).toEqual(['b', 'c', 'a']);
      save.mockRestore();
    });

    test('Cancel keeps the order', async () => {
      await arrange('Custom');
      const before = (await listLibrary()).order;

      await reset('Name A to Z');
      await pressText('Cancel');

      expect((await listLibrary()).order).toEqual(before);
    });
  });

  test('the chosen sort is restored when the screen is rendered again', async () => {
    seedItem({
      id: 'b',
      name: 'Beta.jpg',
      takenAt: '2024-03-01T00:00:00.000Z',
    });
    seedItem({
      id: 'a',
      name: 'Alpha.jpg',
      takenAt: '2024-01-01T00:00:00.000Z',
    });
    await renderGallery();
    await arrange('Name A to Z');

    screen.unmount();
    await renderGallery();

    expect(tiles()).toEqual(['Photo: Alpha.jpg', 'Photo: Beta.jpg']);
  });
});

describe('selection', () => {
  beforeEach(() => {
    jest.mocked(Vibration.vibrate).mockClear();
    seedItem({ id: 'p1', name: 'p1.jpg', takenAt: '2024-01-03T00:00:00Z' });
    seedItem({ id: 'p2', name: 'p2.jpg', takenAt: '2024-01-02T00:00:00Z' });
    seedItem({
      id: 'v1',
      name: 'v1.mp4',
      kind: 'video',
      takenAt: '2024-01-01T00:00:00Z',
    });
  });

  test('a long press selects the tile, taps toggle others, and the count follows', async () => {
    const { onOpen } = await renderGallery();

    await longPress('Photo: p1.jpg');
    expect(screen.getByText('1 selected · 1 KB')).toBeTruthy();
    await press('Photo: p2.jpg');
    expect(screen.getByText('2 selected · 2 KB')).toBeTruthy();
    await press('Photo: p1.jpg');
    expect(screen.getByText('1 selected · 1 KB')).toBeTruthy();
    expect(onOpen).not.toHaveBeenCalled();

    await press('Photo: p2.jpg');
    expect(screen.queryByText(/selected/)).toBeNull();
    await press('Photo: p2.jpg');
    expect(onOpen).toHaveBeenCalledWith('p2', ['p1', 'p2', 'v1']);
  });

  test('the close button and hardware Back clear the selection', async () => {
    await renderGallery();

    await longPress('Photo: p1.jpg');
    await press('Clear selection');
    expect(screen.queryByText(/selected/)).toBeNull();

    await longPress('Photo: p1.jpg');
    const back = hardwareBack.mock.calls.at(-1)![1];
    await act(async () => {
      expect(back()).toBe(true);
    });
    expect(screen.queryByText(/selected/)).toBeNull();
  });

  test('Select all takes every item of the current filter and keeps earlier picks', async () => {
    await renderGallery();
    await filterBy('Photos');
    await longPress('Photo: p1.jpg');

    await press('Select all');
    expect(screen.getByText('2 selected · 2 KB')).toBeTruthy();

    await filterBy('All');
    expect(screen.getByText('2 selected · 2 KB')).toBeTruthy();
    await filterBy('Videos');
    await press('Select all');
    expect(screen.getByText('3 selected · 3 KB')).toBeTruthy();
  });

  test('the bar shows the count and the total size, and follows every toggle and Select all', async () => {
    seedItem({ id: 'm1', name: 'm1.jpg', size: 1_000_000 });
    seedItem({ id: 'm2', name: 'm2.jpg', size: 1.5 * 1_000_000 });
    await renderGallery();

    await longPress('Photo: m1.jpg');
    expect(screen.getByText('1 selected · 1.0 MB')).toBeTruthy();
    await press('Photo: m2.jpg');
    expect(screen.getByText('2 selected · 2.5 MB')).toBeTruthy();
    await press('Photo: m1.jpg');
    expect(screen.getByText('1 selected · 1.5 MB')).toBeTruthy();
    await press('Select all');
    expect(screen.getByText('5 selected · 2.5 MB')).toBeTruthy();
  });

  test('a light vibration marks the start of a selection and each Select all, nothing else', async () => {
    const vibrate = jest.mocked(Vibration.vibrate);
    await renderGallery();

    await longPress('Photo: p1.jpg');
    expect(vibrate).toHaveBeenCalledTimes(1);
    await press('Photo: p2.jpg');
    await longPress('Video: v1.mp4');
    await press('Photo: p2.jpg');
    expect(vibrate).toHaveBeenCalledTimes(1);

    await press('Select all');
    expect(vibrate).toHaveBeenCalledTimes(2);

    await press('Clear selection');
    await longPress('Photo: p1.jpg');
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  test('dragging after a long press selects the tiles between the first and the finger, and lifting keeps selecting', async () => {
    const vibrate = jest.mocked(Vibration.vibrate);
    seedItem({ id: 'p3', name: 'p3.jpg', takenAt: '2023-12-31T00:00:00Z' });
    seedItem({ id: 'p4', name: 'p4.jpg', takenAt: '2023-12-30T00:00:00Z' });
    await renderGallery();
    const stride = tileEdge() + 2;
    // Tiles in order: p1 p2 v1 on the first row, p3 p4 on the second.
    const at = (column: number, row: number): [number, number] => [
      column * stride + 5,
      row * stride + 5,
    ];

    await longPress('Photo: p1.jpg');
    await dragAcross([at(0, 0), at(1, 0), at(0, 1), at(1, 1), at(1, 0)]);

    expect(screen.getByText('2 selected · 2 KB')).toBeTruthy();
    expect(vibrate).toHaveBeenCalledTimes(1);
    await press('Photo: p4.jpg');
    expect(screen.getByText('3 selected · 3 KB')).toBeTruthy();
  });

  test('a drag keeps what was selected before it started', async () => {
    seedItem({ id: 'p3', name: 'p3.jpg', takenAt: '2023-12-31T00:00:00Z' });
    await renderGallery();
    const stride = tileEdge() + 2;

    await longPress('Video: v1.mp4');
    await dragAcross([
      [5, 5],
      [stride + 5, 5],
    ]);

    expect(screen.getByText('3 selected · 3 KB')).toBeTruthy();
  });

  test('the bar offers only actions that apply to something selected', async () => {
    seedItem({ id: 'up', name: 'up.jpg', ...connected });
    await renderGallery();

    await longPress('Photo: p1.jpg');
    expect(isDisabled('Upload')).toBe(false);
    expect(isDisabled('Delete')).toBe(false);
    expect(isDisabled('Remove from phone')).toBe(true);
    expect(isDisabled('Remove from cloud')).toBe(true);

    await press('Photo: up.jpg');
    expect(isDisabled('Remove from phone')).toBe(false);
    expect(isDisabled('Remove from cloud')).toBe(false);
  });

  test('an Uploaded item on a disconnected space can only be removed from the phone', async () => {
    seedItem({ id: 'up', name: 'up.jpg', ...connected, spaceConnected: false });
    await renderGallery();

    await longPress('Photo: up.jpg');

    expect(isDisabled('Remove from phone')).toBe(false);
    expect(isDisabled('Remove from cloud')).toBe(true);
    expect(isDisabled('Delete')).toBe(true);
  });

  test('the bar shows the four primary actions and More, which lists the folder actions and Export', async () => {
    await renderGallery();
    await longPress('Photo: p1.jpg');

    expect(
      screen
        .getAllByRole('button')
        .map(button => button.props.accessibilityLabel)
        .filter(label =>
          [
            'Upload',
            'Remove from phone',
            'Remove from cloud',
            'Delete',
            'More',
            'Add to folder',
            'Export to phone',
          ].includes(label),
        ),
    ).toEqual([
      'Upload',
      'Remove from phone',
      'Remove from cloud',
      'Delete',
      'More',
    ]);

    await press('More');
    expect(screen.getByText('Add to folder')).toBeTruthy();
    expect(screen.getByText('Export to phone')).toBeTruthy();
    expect(screen.queryByText('Move to folder')).toBeNull();
    expect(screen.queryByText('Remove from folder')).toBeNull();
  });

  test('Export to phone saves the items with a local copy, skips Cloud only ones with a count and ends the selection', async () => {
    seedItem({ id: 'up', name: 'up.jpg', ...connected });
    seedItem({
      id: 'away',
      name: 'away.jpg',
      state: 'cloudOnly',
      spaceLabel: 'me',
    });
    await renderGallery();
    await longPress('Photo: p1.jpg');
    await press('Photo: up.jpg');
    await press('Photo: away.jpg');

    await press('More');
    await pressText('Export to phone');

    expect(library.exportedIds()).toEqual(['p1', 'up']);
    expect(
      screen.getByText('2 exported to phone, 1 skipped: download first'),
    ).toBeTruthy();
    expect(screen.queryByText('3 selected')).toBeNull();
  });

  test('a failed export reports done and failed with the reason', async () => {
    library.failExport('p2', 'Not enough storage');
    await renderGallery();
    await longPress('Photo: p1.jpg');
    await press('Photo: p2.jpg');

    await press('More');
    await pressText('Export to phone');

    expect(library.exportedIds()).toEqual(['p1']);
    expect(
      screen.getByText('1 exported to phone, 1 failed: Not enough storage'),
    ).toBeTruthy();
  });

  test('Export to phone is disabled when every selected item is Cloud only', async () => {
    seedItem({
      id: 'away',
      name: 'away.jpg',
      state: 'cloudOnly',
      spaceLabel: 'me',
    });
    await renderGallery();
    await longPress('Photo: away.jpg');

    await press('More');

    expect(
      screen.getByRole('button', { name: 'Export to phone' }).props
        .accessibilityState.disabled,
    ).toBe(true);
  });

  test('Delete on a mixed selection says how many items are skipped and deletes only the eligible ones', async () => {
    seedItem({ id: 'up', name: 'up.jpg', ...connected });
    seedItem({
      id: 'away',
      name: 'away.jpg',
      state: 'cloudOnly',
      spaceLabel: 'other',
    });
    await renderGallery();
    await longPress('Photo: p1.jpg');
    await press('Photo: up.jpg');
    await press('Photo: away.jpg');

    await press('Delete');
    expect(screen.getByText('Delete 2 items?')).toBeTruthy();
    expect(
      screen.getByText(
        'They are deleted from this phone and the cloud. This cannot be undone. 1 item is skipped because it is on a storage space that is not connected.',
      ),
    ).toBeTruthy();
    expect(Object.keys(await states())).toHaveLength(5);

    await act(async () => {
      fireEvent.press(
        within(screen.getByText('Delete 2 items?').parent!.parent!).getByRole(
          'button',
          { name: 'Delete' },
        ),
      );
    });

    expect(await states()).toEqual({
      p2: 'onPhone',
      v1: 'onPhone',
      away: 'cloudOnly',
    });
    expect(screen.getByText('Deleted 2 items')).toBeTruthy();
    expect(screen.queryByText(/selected/)).toBeNull();
    expect(tiles()).toHaveLength(3);
  });

  test('a working message shows while a removal of one item runs and the result replaces it', async () => {
    seedItem({ id: 'u1', name: 'u1.jpg', ...connected });
    const release = cloud.holdRemovals();
    await renderGallery();
    await longPress('Photo: u1.jpg');

    await press('Remove from cloud');

    expect(screen.getByText('Removing 1 item from cloud')).toBeTruthy();
    expect(isDisabled('Remove from cloud')).toBe(true);
    await act(async () => {
      release();
    });

    expect(screen.queryByText('Removing 1 item from cloud')).toBeNull();
    expect(screen.getByText('1 removed from cloud')).toBeTruthy();
  });

  test('a removal of several items shows its progress with Cancel and the result counts the cancelled ones', async () => {
    seedItem({ id: 'u1', name: 'u1.jpg', ...connected });
    seedItem({ id: 'u2', name: 'u2.jpg', ...connected });
    let finish!: (result: RemovalResult) => void;
    jest.spyOn(cloud, 'removeFromCloud').mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    cloud.cancelJob.mockClear();
    await renderGallery();
    await longPress('Photo: u1.jpg');
    await press('Photo: u2.jpg');

    await press('Remove from cloud');

    expect(screen.getByText('Removing from cloud')).toBeTruthy();
    expect(screen.queryByText('Removing 2 items from cloud')).toBeNull();
    act(() => {
      DeviceEventEmitter.emit('HushVaultJobProgress', {
        job: 'removeFromCloud',
        done: 1,
        total: 2,
      });
    });
    expect(screen.getByText('Removing from cloud 1 of 2')).toBeTruthy();
    expect(
      screen.getByRole('progressbar').props.accessibilityValue,
    ).toMatchObject({ now: 50 });

    await press('Cancel');
    expect(cloud.cancelJob).toHaveBeenCalledTimes(1);
    expect(library.cancelJob).not.toHaveBeenCalled();
    await act(async () =>
      finish({ done: ['u1'], skipped: [], failed: [], cancelled: ['u2'] }),
    );

    expect(screen.queryByText(/Removing from cloud/)).toBeNull();
    expect(screen.getByText('1 removed from cloud, 1 cancelled')).toBeTruthy();
  });

  test('an import of several files shows its progress and Cancel reaches the library module', async () => {
    addSource('content://a', { name: 'a.jpg', kind: 'photo', digest: 'a' });
    addSource('content://b', { name: 'b.jpg', kind: 'photo', digest: 'b' });
    jest
      .mocked(pickMedia)
      .mockResolvedValueOnce(['content://a', 'content://b']);
    let finish!: (
      result: Awaited<ReturnType<typeof library.importMedia>>,
    ) => void;
    jest.spyOn(library, 'importMedia').mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    library.cancelJob.mockClear();
    await renderGallery();

    await press('Add media');
    act(() => {
      DeviceEventEmitter.emit('HushVaultJobProgress', {
        job: 'import',
        done: 1,
        total: 2,
      });
    });
    expect(screen.getByText('Importing 1 of 2')).toBeTruthy();

    await press('Cancel');
    expect(library.cancelJob).toHaveBeenCalledTimes(1);
    await act(async () =>
      finish({
        added: [],
        stored: [],
        skipped: 0,
        failed: 0,
        cancelled: 2,
        locationKept: true,
      }),
    );

    expect(screen.queryByText(/Importing/)).toBeNull();
    expect(screen.getByText('0 added, 2 cancelled')).toBeTruthy();
  });

  test('Cancel on the delete confirmation deletes nothing and keeps the selection', async () => {
    await renderGallery();
    await longPress('Photo: p1.jpg');

    await press('Delete');
    expect(screen.getByText('Delete this item?')).toBeTruthy();
    await press('Cancel');

    expect(Object.keys(await states())).toHaveLength(3);
    expect(screen.getByText('1 selected · 1 KB')).toBeTruthy();
  });

  test('Remove from phone with every item eligible runs without a dialog', async () => {
    seedItem({ id: 'u1', name: 'u1.jpg', ...connected });
    seedItem({ id: 'u2', name: 'u2.jpg', ...connected });
    await renderGallery();
    await longPress('Photo: u1.jpg');
    await press('Photo: u2.jpg');

    await press('Remove from phone');

    expect(await states()).toMatchObject({
      u1: 'cloudOnly',
      u2: 'cloudOnly',
    });
    expect(screen.getByText('2 removed from phone')).toBeTruthy();
    expect(screen.queryByText(/selected/)).toBeNull();
  });

  test('Remove from phone on a mixed selection asks first and names why items are skipped', async () => {
    ['u1', 'u2', 'u3'].forEach(id =>
      seedItem({ id, name: `${id}.jpg`, ...connected }),
    );
    await renderGallery();
    await longPress('Photo: u1.jpg');
    await press('Photo: u2.jpg');
    await press('Photo: u3.jpg');
    await press('Photo: p1.jpg');
    await press('Photo: p2.jpg');

    await press('Remove from phone');
    expect(screen.getByText('Remove 3 items from this phone?')).toBeTruthy();
    expect(
      screen.getByText(
        '2 items are skipped because they are not in the cloud.',
      ),
    ).toBeTruthy();
    expect((await states()).u1).toBe('uploaded');
  });

  test('a failed item shows its reason and stays unchanged while the rest finish', async () => {
    seedItem({ id: 'u1', name: 'u1.jpg', ...connected });
    seedItem({ id: 'u2', name: 'u2.jpg', ...connected });
    cloud.failRemoval('u2', 'Drive request failed with 500');
    await renderGallery();
    await longPress('Photo: u1.jpg');
    await press('Photo: u2.jpg');

    await press('Delete');
    await act(async () => {
      fireEvent.press(
        within(screen.getByText('Delete 2 items?').parent!.parent!).getByRole(
          'button',
          { name: 'Delete' },
        ),
      );
    });

    expect(
      screen.getByText('1 deleted, 1 failed: Drive request failed with 500'),
    ).toBeTruthy();
    expect((await states()).u2).toBe('uploaded');
    expect((await states()).u1).toBeUndefined();
  });

  test('nothing can be pressed again while an action is running', async () => {
    seedItem({ id: 'u1', name: 'u1.jpg', ...connected });
    let finish!: (result: RemovalResult) => void;
    jest.spyOn(cloud, 'removeFromCloud').mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    await renderGallery();
    await longPress('Photo: u1.jpg');

    await press('Remove from cloud');
    expect(isDisabled('Remove from cloud')).toBe(true);
    expect(isDisabled('Delete')).toBe(true);
    await act(async () =>
      finish({ done: ['u1'], skipped: [], failed: [], cancelled: [] }),
    );

    expect(screen.getByText('1 removed from cloud')).toBeTruthy();
  });
});

describe('upload', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    ['a', 'b', 'c'].forEach(id => seedItem({ id, name: `${id}.jpg` }));
  });

  // The screen reads upload progress from the native job once a second.
  async function poll() {
    await act(async () => {
      jest.advanceTimersByTime(1000);
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    });
  }

  test('Upload all sends only On phone items and is gone while the run is active', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    seedItem({ id: 'done', name: 'done.jpg', ...connected });
    seedItem({ id: 'far', name: 'far.jpg', state: 'cloudOnly' });
    await renderGallery();

    await press('Upload all');

    expect((await cloud.uploadStatus()).runIds).toEqual(['a', 'b', 'c']);
    expect(screen.getByText('Uploading 3 items')).toBeTruthy();
    expect(screen.queryByLabelText('Upload all')).toBeNull();
  });

  test('Upload all is not offered when nothing is On phone', async () => {
    resetLibrary();
    seedItem({ id: 'done', name: 'done.jpg', ...connected });
    await renderGallery();

    expect(screen.queryByLabelText('Upload all')).toBeNull();
  });

  test('with no storage space connected Upload all and Upload ask to connect one', async () => {
    await renderGallery();

    await press('Upload all');
    expect(screen.getByText('Connect a storage space')).toBeTruthy();
    await pressText('Not now');
    await longPress('Photo: a.jpg');
    await press('Upload');
    expect(screen.getByText('Connect a storage space')).toBeTruthy();
    expect((await cloud.uploadStatus()).running).toBe(false);

    await pressText('Connect');
    expect(navigate).toHaveBeenCalledWith('StorageSpaces');
  });

  test('with two storage spaces Upload all starts without asking where', async () => {
    cloud.seedSpace({ label: 'one@example.com' });
    cloud.seedSpace({ label: 'two@example.com' });
    await renderGallery();

    await press('Upload all');

    expect(screen.queryByText('Upload to')).toBeNull();
    expect(cloud.lastUploadTarget()).toBeNull();
    expect((await cloud.uploadStatus()).runIds).toHaveLength(3);
  });

  test('selected items upload without a dialog and the others stay out', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    seedItem({ id: 'done', name: 'done.jpg', ...connected });
    await renderGallery();
    await longPress('Photo: a.jpg');
    await press('Photo: done.jpg');

    await press('Upload');

    expect((await cloud.uploadStatus()).runIds).toEqual(['a']);
    expect(screen.getByText('Uploading 1 item')).toBeTruthy();
  });

  test('with two storage spaces Upload asks where and the chosen account receives the items', async () => {
    cloud.seedSpace({ label: 'one@example.com' });
    cloud.seedSpace({ label: 'two@example.com', freeBytes: 2 * 1_000_000_000 });
    await renderGallery();
    await longPress('Photo: a.jpg');

    await press('Upload');

    expect(screen.getByText('Upload to')).toBeTruthy();
    expect(screen.getByText('Most free space')).toBeTruthy();
    expect(screen.getByText('2.0 GB free')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText('two@example.com'));
    });
    expect(cloud.lastUploadTarget()).toBe('gdrive:two@example.com');
    expect((await cloud.uploadStatus()).runIds).toEqual(['a']);
  });

  test('choosing Automatic uploads with no target, and dismissing the sheet uploads nothing', async () => {
    cloud.seedSpace({ label: 'one@example.com' });
    cloud.seedSpace({ label: 'two@example.com' });
    await renderGallery();
    await longPress('Photo: a.jpg');

    await press('Upload');
    await press('Close');
    expect((await cloud.uploadStatus()).running).toBe(false);

    await press('Upload');
    await act(async () => {
      fireEvent.press(screen.getByText('Automatic'));
    });
    expect(cloud.lastUploadTarget()).toBeNull();
    expect((await cloud.uploadStatus()).runIds).toEqual(['a']);
  });

  test('with one storage space Upload starts without asking', async () => {
    cloud.seedSpace({ label: 'one@example.com' });
    await renderGallery();
    await longPress('Photo: a.jpg');

    await press('Upload');

    expect(screen.queryByText('Upload to')).toBeNull();
    expect((await cloud.uploadStatus()).runIds).toEqual(['a']);
  });

  test('the run shows Uploading with its percent, Waiting for the rest, and the strip counts items', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    cloud.setItemProgress({ a: { sent: 40, total: 100 } });
    await poll();

    expect(screen.getByText('Uploading 1 of 3')).toBeTruthy();
    expect(screen.getByText('40%')).toBeTruthy();
    expect(screen.getAllByLabelText('Uploading')).toHaveLength(1);
    expect(screen.getAllByLabelText('Waiting')).toHaveLength(2);
    expect(screen.queryByLabelText('Phone only')).toBeNull();
  });

  test('parallel uploads show Uploading and their own percent on every in-flight tile', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    cloud.setItemProgress({
      a: { sent: 10, total: 100 },
      b: { sent: 20, total: 100 },
      c: { sent: 30, total: 100 },
    });
    await poll();

    expect(screen.getAllByLabelText('Uploading')).toHaveLength(3);
    expect(screen.getByText('10%')).toBeTruthy();
    expect(screen.getByText('20%')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();
  });

  test('a progress tick re-renders only the tiles whose mark or percent changed', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    cloud.setItemProgress({ a: { sent: 40, total: 100 } });
    await poll();
    mockTileRenders.clear();

    cloud.setItemProgress({ a: { sent: 60, total: 100 } });
    await poll();
    expect(screen.getByText('60%')).toBeTruthy();
    expect([...mockTileRenders.keys()]).toEqual(['a']);

    mockTileRenders.clear();
    await poll();
    expect(mockTileRenders.size).toBe(0);
  });

  test('a run item that finished uploading shows the Phone and cloud mark while the run continues', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    cloud.setSentIds(['a']);
    cloud.setItemProgress({ b: { sent: 40, total: 100 } });
    await poll();

    expect(screen.getAllByLabelText('Uploading')).toHaveLength(1);
    expect(screen.getAllByLabelText('Waiting')).toHaveLength(1);
    expect(screen.getAllByLabelText('Phone and cloud')).toHaveLength(1);
    expect(screen.queryByLabelText('Phone only')).toBeNull();
    expect(screen.getByLabelText('Photo: a.jpg')).toBeTruthy();
  });

  test('during a run only Remove from phone is possible, and only for Uploaded items outside it', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    seedItem({ id: 'up', name: 'up.jpg', ...connected });
    await renderGallery();
    await press('Upload all');

    await longPress('Photo: up.jpg');
    expect(isDisabled('Remove from phone')).toBe(false);
    expect(isDisabled('Remove from cloud')).toBe(true);
    expect(isDisabled('Upload')).toBe(true);
    expect(isDisabled('Delete')).toBe(true);
    await press('Photo: a.jpg');
    expect(isDisabled('Remove from phone')).toBe(false);
    await press('Photo: up.jpg');
    expect(isDisabled('Remove from phone')).toBe(true);
  });

  test('every item ends up Uploaded and the finished run is reported in a toast', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    cloud.finishUploads(1);
    await poll();
    expect(screen.getByText('Uploading 2 of 3')).toBeTruthy();
    cloud.finishUploads();
    await poll();

    expect(screen.queryByLabelText('Phone only')).toBeNull();
    expect(screen.getByText('3 uploaded')).toBeTruthy();
    expect(screen.queryByText(/Uploading \d of/)).toBeNull();
  });

  test('cancelling keeps finished items Uploaded and Upload all resumes the rest', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    cloud.finishUploads(1);

    await press('Cancel upload');
    await poll();

    expect(screen.getAllByLabelText('Phone only')).toHaveLength(2);
    expect(screen.getByText('1 uploaded. Upload cancelled')).toBeTruthy();

    await press('Upload all');
    cloud.finishUploads();
    await poll();
    expect(screen.queryByLabelText('Phone only')).toBeNull();
  });

  test('a run that ended while the screen was gone is summarised once on the next focus', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');
    screen.unmount();
    cloud.finishUploads(3, { running: false });

    await renderGallery();
    expect(screen.getByText('3 uploaded')).toBeTruthy();

    act(() => jest.advanceTimersByTime(3000));
    expect(screen.queryByText('3 uploaded')).toBeNull();
    await refocus();
    expect(screen.queryByText('3 uploaded')).toBeNull();
  });

  test('an item no space has room for is named in a dialog and stays On phone', async () => {
    cloud.seedSpace({ label: 'me@example.com' });
    await renderGallery();
    await press('Upload all');

    cloud.finishUploads(2, { running: false, noRoom: ['c.jpg'] });
    await poll();

    expect(screen.getByText('Upload not finished')).toBeTruthy();
    expect(
      screen.getByText('2 uploaded. No storage space has room for c.jpg'),
    ).toBeTruthy();
    expect(screen.getAllByLabelText('Phone only')).toHaveLength(1);
  });
});

describe('Cloud only items', () => {
  test('tapping a Cloud only tile opens it like any other and starts no download', async () => {
    seedItem({
      id: 'c',
      name: 'c.mp4',
      kind: 'video',
      state: 'cloudOnly',
      spaceLabel: 'me@example.com',
      spaceConnected: true,
    });
    const { onOpen } = await renderGallery();

    await press('Video: c.mp4');

    expect(onOpen).toHaveBeenCalledWith('c', ['c']);
    expect(cloud.downloadingId()).toBeNull();
    expect(screen.queryByText(/Downloading/)).toBeNull();
  });
});
