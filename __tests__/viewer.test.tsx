import React from 'react';
import { FlatList, Image, PixelRatio } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MediaDetailScreen } from '../src/screens/MediaDetailScreen';
import { ToastProvider } from '../src/components/Toast';
import { loadLibrary } from '../src/platform/libraryStore';
import * as cloud from './support/fakeCloudVault';
import * as library from './support/fakeLocalLibrary';
import {
  exportedIds,
  failExport,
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
jest.mock('react-native-video', () => 'Video');
const mockReadFile = jest.fn();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => false,
  readFile: (...args: unknown[]) => mockReadFile(...args),
}));

const WIDTH = 400;
const uploaded = {
  state: 'uploaded',
  spaceLabel: 'me',
  spaceConnected: true,
} as const;
const ACTIONS = [
  'Cancel upload',
  'Upload',
  'Remove from phone',
  'Remove from cloud',
  'Export to phone',
  'Delete',
];

beforeEach(() => {
  mockReadFile.mockReset();
  resetLibrary();
  cloud.resetCloud();
  jest
    .spyOn(Image, 'getSize')
    .mockImplementation(((
      _uri: string,
      success: (w: number, h: number) => void,
    ) => success(400, 300)) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function renderViewer(
  id: string,
  ids: string[],
  folderId: string | null = null,
) {
  const goBack = jest.fn();
  const navigate = jest.fn();
  await act(async () => {
    await loadLibrary();
  });
  const { unmount } = render(
    <ToastProvider>
      <MediaDetailScreen
        route={{ params: { id, ids, folderId } } as never}
        navigation={{ goBack, navigate } as never}
      />
    </ToastProvider>,
  );
  await settle();
  act(() => {
    fireEvent(screen.root!, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: WIDTH, height: 800 } },
    });
  });
  await settle();
  return { goBack, navigate, unmount };
}

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
  await settle();
}

async function typeName(name: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText('Name'), name);
  });
}

async function pressText(text: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(text));
  });
  await settle();
}

async function swipeTo(position: number) {
  await act(async () => {
    fireEvent(screen.UNSAFE_getByType(FlatList), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: WIDTH * position, y: 0 } },
    });
  });
}

function offered() {
  return ACTIONS.filter(label => screen.queryByText(label));
}

describe('paging', () => {
  test('opens on the tapped item and swipes through the given order', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    seedItem({ id: 'c', name: 'c.jpg' });
    await renderViewer('b', ['c', 'b', 'a']);

    expect(screen.getByLabelText('Photo: b.jpg').props.source).toEqual({
      uri: 'file:///library/media/b.jpg',
    });
    await press('Details');
    expect(screen.getByText('b.jpg')).toBeTruthy();
    await press('Close');

    await swipeTo(2);
    await press('Details');
    expect(screen.getByText('a.jpg')).toBeTruthy();
  });

  test('turning the phone keeps the shown item', async () => {
    const scrollToIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    ['a', 'b', 'c'].forEach(id => seedItem({ id, name: `${id}.jpg` }));
    await renderViewer('a', ['a', 'b', 'c']);
    await swipeTo(2);

    act(() => {
      fireEvent(screen.root!, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 800, height: WIDTH } },
      });
    });
    act(() => {
      fireEvent(
        screen.UNSAFE_getByType(FlatList),
        'contentSizeChange',
        2400,
        WIDTH,
      );
    });

    expect(scrollToIndex).toHaveBeenLastCalledWith({
      index: 2,
      animated: false,
    });
    await press('Details');
    expect(screen.getByText('c.jpg')).toBeTruthy();
  });

  test('a video plays from its stored file', async () => {
    seedItem({
      id: 'v',
      name: 'v.mp4',
      kind: 'video',
      mimeType: 'video/mp4',
      fileUri: 'file:///library/media/v.mp4',
    });
    await renderViewer('v', ['v']);

    expect(screen.UNSAFE_getByType('Video' as never).props.source).toEqual({
      uri: 'file:///library/media/v.mp4',
    });
  });
});

describe('a file that cannot be previewed', () => {
  const CANT = /can't be previewed/;

  async function pressFirst(label: string) {
    await act(async () => {
      fireEvent.press(screen.getAllByLabelText(label)[0]);
    });
    await settle();
  }

  test('a photo that never got a thumbnail opens the page with its name, Details and Export', async () => {
    seedItem({ id: 'x', name: 'broken.jpg', thumbUri: null });
    await renderViewer('x', ['x']);

    expect(screen.getByText('broken.jpg')).toBeTruthy();
    expect(screen.getByText(CANT)).toBeTruthy();
    expect(screen.queryByLabelText('Photo: broken.jpg')).toBeNull();

    await press('Export');
    expect(exportedIds()).toEqual(['x']);

    await pressFirst('Details');
    expect(screen.getByText('image/jpeg')).toBeTruthy();
  });

  test('an image that fails to load is replaced by the page', async () => {
    seedItem({ id: 'x', name: 'x.jpg' });
    await renderViewer('x', ['x']);
    expect(screen.queryByText(CANT)).toBeNull();

    await act(async () => {
      fireEvent(screen.getByLabelText('Photo: x.jpg'), 'error');
    });

    expect(screen.getByText(CANT)).toBeTruthy();
    expect(screen.queryByLabelText('Photo: x.jpg')).toBeNull();
  });

  test('an image whose size cannot be read shows the page', async () => {
    jest
      .spyOn(Image, 'getSize')
      .mockImplementation(((
        _uri: string,
        _success: unknown,
        failure: () => void,
      ) => failure()) as never);
    seedItem({ id: 'x', name: 'x.jpg' });

    await renderViewer('x', ['x']);

    expect(screen.getByText(CANT)).toBeTruthy();
  });

  test('a video the player rejects shows the page', async () => {
    seedItem({
      id: 'v',
      name: 'v.mkv',
      kind: 'video',
      mimeType: 'video/x-matroska',
    });
    await renderViewer('v', ['v']);

    await act(async () => {
      fireEvent(screen.UNSAFE_getByType('Video' as never), 'error');
    });

    expect(screen.getByText(CANT)).toBeTruthy();
  });

  test('a kind the viewer does not know shows the page', async () => {
    seedItem({ id: 'd', name: 'd.bin', kind: 'archive' as never });
    await renderViewer('d', ['d']);

    expect(screen.getByText(CANT)).toBeTruthy();
  });

  test('swiping on from the page shows the next item', async () => {
    seedItem({ id: 'x', name: 'x.jpg', thumbUri: null });
    seedItem({ id: 'b', name: 'b.jpg' });
    await renderViewer('x', ['x', 'b']);
    expect(screen.getByText(CANT)).toBeTruthy();

    await swipeTo(1);

    await pressFirst('Details');
    expect(screen.getByText('b.jpg')).toBeTruthy();
  });
});

describe('PDF', () => {
  const pdf = {
    id: 'd',
    name: 'lease.pdf',
    kind: 'document' as const,
    mimeType: 'application/pdf',
  };

  test('opens as a list of pages drawn at the screen width and closes with the viewer', async () => {
    library.openPdf.mockResolvedValueOnce([
      { w: 600, h: 800 },
      { w: 600, h: 800 },
      { w: 600, h: 800 },
    ]);
    seedItem(pdf);
    const { unmount } = await renderViewer('d', ['d']);

    expect(library.openPdf).toHaveBeenCalledWith('d');
    expect(screen.getByLabelText('Page 1 of 3')).toBeTruthy();
    expect(library.renderPdfPage).toHaveBeenCalledWith(
      'd',
      0,
      Math.round(WIDTH * PixelRatio.get()),
    );

    unmount();
    expect(library.closePdf).toHaveBeenCalled();
  });

  test('a protected or damaged PDF shows the page', async () => {
    library.openPdf.mockRejectedValueOnce(new Error('password'));
    seedItem(pdf);
    await renderViewer('d', ['d']);

    expect(screen.getByText(/can't be previewed/)).toBeTruthy();
  });

  test('a PDF without a thumbnail is not opened', async () => {
    seedItem({ ...pdf, thumbUri: null });
    await renderViewer('d', ['d']);

    expect(screen.getByText(/can't be previewed/)).toBeTruthy();
    expect(library.openPdf).not.toHaveBeenCalled();
  });
});

describe('SVG', () => {
  const svgItem = {
    id: 's',
    name: 's.svg',
    mimeType: 'image/svg+xml',
    fileUri: 'file:///library/media/s.svg',
    thumbUri: null,
  };

  test('is drawn from its file even without a thumbnail', async () => {
    mockReadFile.mockResolvedValue(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"><rect width="30" height="20"/></svg>',
    );
    seedItem(svgItem);

    await renderViewer('s', ['s']);

    expect(mockReadFile).toHaveBeenCalledWith(svgItem.fileUri, 'utf8');
    expect(screen.getByLabelText('Photo: s.svg')).toBeTruthy();
    expect(screen.queryByText(/can't be previewed/)).toBeNull();
  });

  test('a file that cannot be read or has no size shows the page', async () => {
    mockReadFile.mockRejectedValue(new Error('gone'));
    seedItem(svgItem);
    await renderViewer('s', ['s']);
    expect(screen.getByText(/can't be previewed/)).toBeTruthy();

    mockReadFile.mockReset().mockResolvedValue('<svg xmlns="x"></svg>');
    seedItem({ ...svgItem, id: 't', name: 't.svg' });
    await renderViewer('t', ['t']);
    expect(screen.getAllByText(/can't be previewed/).length).toBeGreaterThan(0);
  });
});

describe('opening', () => {
  test('the tapped item and its sheets show without waiting for the library or the upload status', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    jest
      .spyOn(cloud, 'uploadStatus')
      .mockReturnValue(new Promise(() => undefined));
    const list = jest.spyOn(library, 'listLibrary');
    await renderViewer('b', ['a', 'b']);

    expect(screen.getByLabelText('Photo: b.jpg')).toBeTruthy();
    await press('More');
    expect(screen.getByText('Rename')).toBeTruthy();
    await pressText('Rename');
    expect(screen.getByLabelText('Name').props.value).toBe('b.jpg');
    expect(list).toHaveBeenCalledTimes(1);
  });

  test('a change made elsewhere shows on the open page', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    await renderViewer('a', ['a']);
    expect(screen.getByLabelText('Add to favourites')).toBeTruthy();

    await act(async () => {
      await library.setFavourite('a', true);
    });

    expect(screen.getByLabelText('Remove from favourites')).toBeTruthy();
  });
});

describe('actions', () => {
  test('More offers Add to folder for any item and adds the shown item to the chosen folder', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    seedFolder('trips', 'Trips');
    await renderViewer('b', ['a', 'b']);

    await press('More');
    await pressText('Add to folder');
    await pressText('Trips');

    expect((await listLibrary()).folders[0].itemIds).toEqual(['b']);
    expect(screen.getByText('1 item added to Trips')).toBeTruthy();
  });

  test('Move to folder is offered only when opened from a folder, moves the shown item and can be undone', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    seedFolder('trips', 'Trips', ['a', 'b']);
    seedFolder('pets', 'Pets', ['b']);
    const all = await renderViewer('b', ['a', 'b']);
    await press('More');
    expect(screen.queryByText('Move to folder')).toBeNull();
    all.unmount();

    await renderViewer('b', ['a', 'b'], 'trips');
    await press('More');
    await pressText('Move to folder');
    expect(screen.queryByText('2 items')).toBeNull();
    await pressText('Pets');

    let folders = (await listLibrary()).folders;
    expect(folders.map(folder => folder.itemIds)).toEqual([['a'], ['b']]);
    expect(screen.getByText('1 item moved to Pets')).toBeTruthy();

    await press('Undo');

    folders = (await listLibrary()).folders;
    expect(folders.map(folder => [...folder.itemIds].sort())).toEqual([
      ['a', 'b'],
      ['b'],
    ]);
    expect(screen.getByText('Undone')).toBeTruthy();
  });

  test('Undo after Add to folder from the viewer removes the item again', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedFolder('trips', 'Trips');
    await renderViewer('a', ['a']);
    await press('More');
    await pressText('Add to folder');
    await pressText('Trips');
    expect((await listLibrary()).folders[0].itemIds).toEqual(['a']);

    await press('Undo');
    expect((await listLibrary()).folders[0].itemIds).toEqual([]);
    expect(screen.getByText('Undone')).toBeTruthy();
  });

  test('Set as folder cover is offered only when opened from a folder and sets that folder cover', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    seedFolder('trips', 'Trips', ['a', 'b']);
    const all = await renderViewer('b', ['a', 'b']);
    await press('More');
    expect(screen.queryByText('Set as folder cover')).toBeNull();
    all.unmount();

    await renderViewer('b', ['a', 'b'], 'trips');
    await press('More');
    await pressText('Set as folder cover');

    expect((await listLibrary()).folders[0].coverId).toBe('b');
    expect(screen.getByText('Folder cover set')).toBeTruthy();
  });

  test('the More sheet lists only the actions that apply to the item', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    seedItem({ id: 'u', name: 'u.jpg', ...uploaded });
    seedItem({
      id: 'c',
      name: 'c.jpg',
      ...uploaded,
      state: 'cloudOnly',
    });
    await renderViewer('p', ['p', 'u', 'c']);

    await press('More');
    expect(offered()).toEqual(['Upload', 'Export to phone', 'Delete']);
    await press('Close');

    await swipeTo(1);
    await press('More');
    expect(offered()).toEqual([
      'Remove from phone',
      'Remove from cloud',
      'Export to phone',
      'Delete',
    ]);
    await press('Close');

    await swipeTo(2);
    await press('More');
    expect(offered()).toEqual(['Delete']);
  });

  test('Export to phone from More saves the shown item and reports it', async () => {
    seedItem({ id: 'u', name: 'u.jpg', ...uploaded });
    await renderViewer('u', ['u']);

    await press('More');
    await pressText('Export to phone');

    expect(exportedIds()).toEqual(['u']);
    expect(screen.getByText('1 exported to phone')).toBeTruthy();
  });

  test('a failed export from More shows the reason', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    failExport('p', 'Not enough storage');
    await renderViewer('p', ['p']);

    await press('More');
    await pressText('Export to phone');

    expect(exportedIds()).toEqual([]);
    expect(screen.getByText('1 failed: Not enough storage')).toBeTruthy();
  });

  test('with two storage spaces Upload asks where and passes the chosen space', async () => {
    cloud.seedSpace({ label: 'one' });
    cloud.seedSpace({ label: 'two' });
    seedItem({ id: 'p', name: 'p.jpg' });
    await renderViewer('p', ['p']);

    await press('More');
    await pressText('Upload');
    expect(screen.getByText('Upload to')).toBeTruthy();
    await pressText('two');

    expect(cloud.lastUploadTarget()).toBe('gdrive:two');
    expect(screen.getByText('Uploading 1 item')).toBeTruthy();
  });

  test('choosing Automatic passes no target', async () => {
    cloud.seedSpace({ label: 'one' });
    cloud.seedSpace({ label: 'two' });
    seedItem({ id: 'p', name: 'p.jpg' });
    await renderViewer('p', ['p']);

    await press('More');
    await pressText('Upload');
    await pressText('Automatic');

    expect(cloud.lastUploadTarget()).toBeNull();
    expect(screen.getByText('Uploading 1 item')).toBeTruthy();
  });

  test('without a connected storage space Upload asks to connect one and Connect opens Storage spaces', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    const { navigate } = await renderViewer('p', ['p']);

    await press('More');
    await pressText('Upload');

    expect(screen.getByText('Connect a storage space')).toBeTruthy();
    expect((await cloud.uploadStatus()).running).toBe(false);
    await pressText('Connect');
    expect(navigate).toHaveBeenCalledWith('StorageSpaces');
  });

  test('an item in the running upload offers only Cancel upload', async () => {
    cloud.seedSpace({ label: 'me' });
    seedItem({ id: 'p', name: 'p.jpg' });
    await renderViewer('p', ['p']);

    await press('More');
    await pressText('Upload');
    expect(screen.getByText('Uploading 1 item')).toBeTruthy();

    await press('More');
    expect(offered()).toEqual(['Cancel upload']);
    await pressText('Cancel upload');
    expect(screen.getByText('Upload cancelled')).toBeTruthy();
  });

  test('Delete asks first, then removes the item and moves to the next one', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg', ...uploaded });
    seedItem({ id: 'c', name: 'c.jpg' });
    const { goBack } = await renderViewer('b', ['a', 'b', 'c']);

    await press('More');
    await pressText('Delete');
    expect(screen.getByText('Delete this item?')).toBeTruthy();
    expect(
      screen.getByText(
        'It is deleted from this phone and the cloud. This cannot be undone.',
      ),
    ).toBeTruthy();
    expect((await listLibrary()).items).toHaveLength(3);
    await pressText('Delete');

    expect((await listLibrary()).items.map(item => item.id)).toEqual([
      'a',
      'c',
    ]);
    expect(screen.getByText('Deleted 1 item')).toBeTruthy();
    await press('Details');
    expect(screen.getByText('c.jpg')).toBeTruthy();
    expect(goBack).not.toHaveBeenCalled();
  });

  test('deleting the last item shows the previous one, deleting the only item leaves', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    seedItem({ id: 'b', name: 'b.jpg' });
    const { goBack } = await renderViewer('b', ['a', 'b']);

    await press('More');
    await pressText('Delete');
    await pressText('Delete');
    await press('Details');
    expect(screen.getByText('a.jpg')).toBeTruthy();
    await press('Close');

    await press('More');
    await pressText('Delete');
    await pressText('Delete');
    expect(goBack).toHaveBeenCalled();
    expect((await listLibrary()).items).toEqual([]);
  });

  test('Cancel on the dialog keeps the item', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    await renderViewer('a', ['a']);

    await press('More');
    await pressText('Delete');
    await pressText('Cancel');

    expect((await listLibrary()).items).toHaveLength(1);
    expect(screen.queryByText('Delete this item?')).toBeNull();
  });

  test('a failed delete says why and keeps the item', async () => {
    seedItem({ id: 'a', name: 'a.jpg', ...uploaded });
    cloud.failRemoval('a', 'Drive request failed with 500');
    const { goBack } = await renderViewer('a', ['a']);

    await press('More');
    await pressText('Delete');
    await pressText('Delete');

    expect(
      screen.getByText('1 failed: Drive request failed with 500'),
    ).toBeTruthy();
    expect((await listLibrary()).items).toHaveLength(1);
    expect(goBack).not.toHaveBeenCalled();
  });

  test('a working message with a spinner shows while a removal runs and the result replaces it', async () => {
    seedItem({ id: 'a', name: 'a.jpg', ...uploaded });
    seedItem({ id: 'b', name: 'b.jpg' });
    const release = cloud.holdRemovals();
    await renderViewer('a', ['a', 'b']);

    await press('More');
    await pressText('Delete');
    await pressText('Delete');

    expect(screen.getByText('Deleting 1 item')).toBeTruthy();
    expect(
      screen.getByLabelText('More').props.accessibilityState.disabled,
    ).toBe(true);
    await act(async () => {
      release();
    });
    await settle();

    expect(screen.queryByText('Deleting 1 item')).toBeNull();
    expect(screen.getByText('Deleted 1 item')).toBeTruthy();
  });

  test('Remove from phone turns the item Cloud only', async () => {
    seedItem({ id: 'u', name: 'u.jpg', ...uploaded });
    await renderViewer('u', ['u']);

    await press('More');
    await pressText('Remove from phone');

    expect((await listLibrary()).items[0].state).toBe('cloudOnly');
    expect(screen.getByText('1 removed from phone')).toBeTruthy();
    expect(screen.getByLabelText('Download')).toBeTruthy();
    expect(screen.getByLabelText('Cloud only')).toBeTruthy();
    expect(screen.queryByLabelText('Phone and cloud')).toBeNull();
  });
});

describe('storage state in the bar', () => {
  test('shows where the item is and says it in a toast when tapped', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    seedItem({ id: 'u', name: 'u.jpg', ...uploaded });
    seedItem({ id: 'c', name: 'c.jpg', state: 'cloudOnly' });
    await renderViewer('p', ['p', 'u', 'c']);
    expect(screen.getByLabelText('Phone only')).toBeTruthy();

    await press('Phone only');
    expect(screen.getAllByText('Phone only')).toHaveLength(1);

    await swipeTo(1);
    expect(screen.getByLabelText('Phone and cloud')).toBeTruthy();
    await swipeTo(2);
    expect(screen.getByLabelText('Cloud only')).toBeTruthy();
  });
});

describe('favourite and rename', () => {
  test('the heart marks the item as a favourite and toggles back', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    await renderViewer('a', ['a']);

    await press('Add to favourites');
    expect((await listLibrary()).items[0].favourite).toBe(true);
    expect(screen.queryByLabelText('Add to favourites')).toBeNull();

    await press('Remove from favourites');
    expect((await listLibrary()).items[0].favourite).toBe(false);
    expect(screen.getByLabelText('Add to favourites')).toBeTruthy();
  });

  test('an item that is already a favourite opens with a filled heart', async () => {
    seedItem({ id: 'a', name: 'a.jpg', favourite: true });
    await renderViewer('a', ['a']);

    expect(screen.getByLabelText('Remove from favourites')).toBeTruthy();
  });

  test('Rename opens with the current name, saves the new one and Details shows it', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    await renderViewer('a', ['a']);

    await press('More');
    await pressText('Rename');
    expect(screen.getByLabelText('Name').props.value).toBe('a.jpg');
    await typeName('  Beach  ');
    await pressText('Save');

    expect((await listLibrary()).items[0].name).toBe('Beach');
    expect(screen.queryByLabelText('Name')).toBeNull();
    await press('Details');
    expect(screen.getByText('Beach')).toBeTruthy();
    expect(screen.queryByText('a.jpg')).toBeNull();
  });

  test('an empty name is refused and the old name is kept', async () => {
    seedItem({ id: 'a', name: 'a.jpg' });
    await renderViewer('a', ['a']);

    await press('More');
    await pressText('Rename');
    await typeName('   ');
    await pressText('Save');

    expect(screen.getByText('Enter a name')).toBeTruthy();
    expect((await listLibrary()).items[0].name).toBe('a.jpg');
  });
});

describe('details', () => {
  test('show name, date, size, type and state', async () => {
    seedItem({
      id: 'u',
      name: 'u.jpg',
      size: 2 * 1_000_000,
      takenAt: '2024-03-05T10:30:00.000Z',
      ...uploaded,
    });
    await renderViewer('u', ['u']);

    await press('Details');

    expect(screen.getByText('u.jpg')).toBeTruthy();
    expect(screen.getByText('2.0 MB')).toBeTruthy();
    expect(screen.getByText('image/jpeg')).toBeTruthy();
    expect(screen.getByText('Phone and cloud')).toBeTruthy();
    expect(screen.getByText('me')).toBeTruthy();
    expect(screen.getByText(/2024/)).toBeTruthy();
    expect(screen.queryByText('Duration')).toBeNull();
  });

  test('show the duration of a video', async () => {
    seedItem({
      id: 'v',
      name: 'v.mp4',
      kind: 'video',
      mimeType: 'video/mp4',
      durationMs: 83_000,
    });
    await renderViewer('v', ['v']);

    await press('Details');

    expect(screen.getByText('1:23')).toBeTruthy();
    expect(screen.getByText('Phone only')).toBeTruthy();
  });
});

describe('Cloud only item', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    seedItem({
      id: 'c',
      name: 'c.jpg',
      ...uploaded,
      state: 'cloudOnly',
    });
  });

  test('Download shows progress, then the media like a local item', async () => {
    await renderViewer('c', ['c']);
    expect(screen.queryByLabelText('Photo: c.jpg')).toBeNull();

    await press('Download');
    expect(screen.getByText('Downloading')).toBeTruthy();
    cloud.setDownloadProgress(50, 200);
    await act(async () => {
      jest.advanceTimersByTime(1000);
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    });
    expect(screen.getByText('Downloading, 25%')).toBeTruthy();

    await act(async () => cloud.finishDownload());
    await settle();

    expect(screen.getByLabelText('Photo: c.jpg')).toBeTruthy();
    expect(screen.queryByLabelText('Download')).toBeNull();
  });

  test('a failed download shows the error and Download tries again', async () => {
    await renderViewer('c', ['c']);

    await press('Download');
    await act(async () => cloud.failDownload());
    await settle();

    expect(screen.getByText('Drive request failed with 500')).toBeTruthy();
    expect(screen.getByLabelText('Download')).toBeTruthy();
  });

  test('Download on an account that is not connected says to connect it', async () => {
    seedItem({
      id: 'd',
      name: 'd.jpg',
      state: 'cloudOnly',
      spaceLabel: 'other@example.com',
    });
    await renderViewer('d', ['d']);

    await press('Download');

    expect(
      screen.getByText('Connect other@example.com to download'),
    ).toBeTruthy();
    expect(cloud.downloadingId()).toBeNull();
  });

  test('leaving the screen cancels the download', async () => {
    await renderViewer('c', ['c']);
    await press('Download');
    expect(cloud.downloadingId()).toBe('c');

    screen.unmount();
    await settle();

    expect(cloud.downloadingId()).toBeNull();
  });

  test('swiping to another item cancels the download', async () => {
    seedItem({ id: 'p', name: 'p.jpg' });
    await renderViewer('c', ['c', 'p']);
    await press('Download');

    await swipeTo(1);
    await settle();

    expect(cloud.downloadingId()).toBeNull();
    expect(screen.queryByText(/Drive request|cancelled/)).toBeNull();
  });
});
