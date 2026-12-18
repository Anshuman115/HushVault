import React from 'react';
import { AppState, Image } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MediaDetailScreen } from '../src/screens/MediaDetailScreen';
import { ToastProvider } from '../src/components/Toast';
import { LockedContext } from '../src/components/useLocked';
import { loadLibrary } from '../src/platform/libraryStore';
import * as cloud from './support/fakeCloudVault';
import {
  listLibrary,
  resetLibrary,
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
let mockPreferencesFile: string | null = null;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  exists: async () => mockPreferencesFile !== null,
  readFile: async () => mockPreferencesFile,
  writeFile: async (_path: string, contents: string) => {
    mockPreferencesFile = contents;
  },
}));

beforeEach(() => {
  resetLibrary();
  cloud.resetCloud();
  mockPreferencesFile = null;
  jest
    .spyOn(Image, 'getSize')
    .mockImplementation(((
      _uri: string,
      success: (w: number, h: number) => void,
    ) => success(400, 300)) as never);
});

afterEach(() => jest.restoreAllMocks());

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function renderViewer(ids: string[]) {
  await act(async () => {
    await loadLibrary();
  });
  const { unmount } = render(
    <ToastProvider>
      <MediaDetailScreen
        route={{ params: { id: ids[0], ids, folderId: null } } as never}
        navigation={{ goBack: jest.fn() } as never}
      />
    </ToastProvider>,
  );
  await settle();
  act(() => {
    fireEvent(screen.root!, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } },
    });
  });
  await settle();
  return unmount;
}

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
  await settle();
}

async function rotate() {
  await press('More');
  await act(async () => {
    fireEvent.press(screen.getByText('Rotate'));
  });
  await settle();
}

function rotationOf(id: string) {
  return listLibrary().then(
    library => library.items.find(item => item.id === id)!.rotation,
  );
}

test('four rotations return to the start and the viewer keeps the angle after a restart', async () => {
  const upload = jest.spyOn(cloud, 'startUpload');
  seedItem({ id: 'a', name: 'a.jpg' });
  const unmount = await renderViewer(['a']);

  await rotate();
  expect(await rotationOf('a')).toBe(90);
  unmount();
  await renderViewer(['a']);
  const style = screen.getByLabelText('Photo: a.jpg').props.style;
  expect(JSON.stringify(style)).toContain('90deg');

  await rotate();
  await rotate();
  await rotate();

  expect(await rotationOf('a')).toBe(0);
  expect(upload).not.toHaveBeenCalled();
});

test('a Cloud only photo can be rotated and a video cannot', async () => {
  seedItem({ id: 'c', name: 'c.jpg', state: 'cloudOnly' });
  seedItem({ id: 'v', name: 'v.mp4', kind: 'video' });
  const unmount = await renderViewer(['c']);
  await rotate();
  expect(await rotationOf('c')).toBe(90);
  unmount();

  await renderViewer(['v']);
  await press('More');

  expect(screen.getByText('Rename')).toBeTruthy();
  expect(screen.queryByText('Rotate')).toBeNull();
  expect(screen.queryByLabelText('Rotate')).toBeNull();
});

test('mute is shared by every video and survives a restart', async () => {
  seedItem({ id: 'v', name: 'v.mp4', kind: 'video' });
  seedItem({ id: 'w', name: 'w.mp4', kind: 'video' });
  const unmount = await renderViewer(['v']);
  expect(screen.UNSAFE_getByType('Video' as never).props.muted).toBe(false);

  await press('Mute');
  unmount();
  await renderViewer(['w']);

  expect(screen.UNSAFE_getByType('Video' as never).props.muted).toBe(true);
  expect(screen.getByLabelText('Unmute')).toBeTruthy();
});

test('a video pauses while the vault is locked and plays on only if it was playing', async () => {
  seedItem({ id: 'v', name: 'v.mp4', kind: 'video' });
  const route = { params: { id: 'v', ids: ['v'], folderId: null } } as never;
  const viewer = (locked: boolean) => (
    <LockedContext.Provider value={locked}>
      <ToastProvider>
        <MediaDetailScreen
          route={route}
          navigation={{ goBack: jest.fn() } as never}
        />
      </ToastProvider>
    </LockedContext.Provider>
  );
  await act(async () => {
    await loadLibrary();
  });
  const { rerender } = render(viewer(false));
  await settle();
  act(() => {
    fireEvent(screen.root!, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } },
    });
  });
  await settle();
  const video = () => screen.UNSAFE_getByType('Video' as never);
  // The jest AppState mock has no current state; the app is in front when it is 'active'.
  Object.assign(AppState, { currentState: 'active' });

  expect(video().props.paused).toBe(false);
  rerender(viewer(true));
  act(() =>
    video().props.onPlaybackStateChanged({
      isPlaying: false,
      isSeeking: false,
    }),
  );
  expect(video().props.paused).toBe(true);
  rerender(viewer(false));
  expect(video().props.paused).toBe(false);

  act(() =>
    video().props.onPlaybackStateChanged({
      isPlaying: false,
      isSeeking: false,
    }),
  );
  rerender(viewer(true));
  rerender(viewer(false));
  expect(video().props.paused).toBe(true);

  act(() =>
    video().props.onPlaybackStateChanged({ isPlaying: true, isSeeking: false }),
  );
  expect(video().props.paused).toBe(false);
});
