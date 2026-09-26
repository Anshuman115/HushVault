import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { EmptyState } from '../src/components/EmptyState';
import { PillTabs } from '../src/components/PillTabs';
import { VaultScreen } from '../src/screens/VaultScreen';
import { pickFileBytes, pickMedia } from '../src/platform/mediaPicker';
import { getMediaDurationMs } from '../src/platform/mediaDuration';

jest.mock('../src/platform/mediaPicker', () => ({
  pickFileBytes: jest.fn(),
  pickMedia: jest.fn(),
}));

jest.mock('../src/platform/mediaDuration', () => ({
  getMediaDurationMs: jest.fn(),
}));

jest.mock('../src/platform/privateFileSystem', () => ({
  bytesToDataUri: jest.fn(() => 'data:image/png;base64,preview'),
}));

test('vault controls expose HushVault media filters and import action', () => {
  let renderer!: ReturnType<typeof ReactTestRenderer.create>;
  act(() => {
    renderer = ReactTestRenderer.create(
      <>
        <PillTabs
          tabs={[
            { key: 'photo', label: 'Photos' },
            { key: 'video', label: 'Videos' },
            { key: 'all', label: 'All' },
          ]}
          selected="all"
          onChange={jest.fn()}
        />
        <EmptyState onImport={jest.fn()} />
      </>,
    );
  });
  expect(renderer.root.findByProps({ children: 'Photos' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Videos' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'All' })).toBeTruthy();
  expect(renderer.root.findByProps({ children: 'Import Media' })).toBeTruthy();
});

test('loads and persists the complete custom gallery order', async () => {
  const items = [
    {
      id: 'first',
      name: 'first.jpg',
      mimeType: 'image/jpeg',
      size: 1,
      importedAt: '2024-01-01T00:00:00.000Z',
      digest: 'digest-first',
    },
    {
      id: 'second',
      name: 'second.jpg',
      mimeType: 'image/jpeg',
      size: 2,
      importedAt: '2024-01-02T00:00:00.000Z',
      digest: 'digest-second',
    },
    {
      id: 'third',
      name: 'third.jpg',
      mimeType: 'image/jpeg',
      size: 3,
      importedAt: '2024-01-03T00:00:00.000Z',
      digest: 'digest-third',
    },
  ];
  const customOrder = ['second', 'first', 'third'];
  const repository = {
    listItems: jest.fn(async () => items),
    getCustomOrder: jest.fn(async () => customOrder),
    setCustomOrder: jest.fn(async () => undefined),
    readBytes: jest.fn(async () => new Uint8Array()),
  };
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let renderer!: ReactTestRenderer.ReactTestRenderer;

  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider
        value={{ top: 0, right: 0, bottom: 0, left: 0 }}
      >
        <VaultScreen
          session={{ repository } as never}
          onLock={jest.fn()}
          onSettings={jest.fn()}
          onOpen={jest.fn()}
        />
      </SafeAreaInsetsContext.Provider>,
    );
    await Promise.resolve();
  });

  expect(repository.getCustomOrder).toHaveBeenCalledTimes(1);

  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Arrange gallery' })
      .props.onPress();
  });
  const options = alert.mock.calls[0][2] as Array<{
    text: string;
    onPress?: () => void;
  }>;

  await act(async () => {
    options.find(option => option.text === 'Custom order')?.onPress?.();
    await Promise.resolve();
  });

  expect(repository.setCustomOrder).toHaveBeenCalledWith(customOrder);
  expect(
    renderer.root
      .findAllByProps({ accessibilityRole: 'button' })
      .filter(button =>
        /^Photo: (first|second|third)\.jpg$/.test(
          button.props.accessibilityLabel,
        ),
      )
      .map(button => button.props.accessibilityLabel)
      .filter((label, index, labels) => labels.indexOf(label) === index),
  ).toEqual(['Photo: second.jpg', 'Photo: first.jpg', 'Photo: third.jpg']);

  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Move second.jpg later' })
      .props.onPress();
    await Promise.resolve();
  });
  expect(repository.setCustomOrder).toHaveBeenLastCalledWith([
    'first',
    'second',
    'third',
  ]);

  await act(async () => {
    renderer.unmount();
  });
  alert.mockRestore();
});

test('extracts duration for videos without adding metadata to photos', async () => {
  const picked = [
    {
      uri: 'blob:https://hushvault.local/photo',
      name: 'photo.jpg',
      type: 'image/jpeg',
      size: 3,
    },
    {
      uri: 'blob:https://hushvault.local/video',
      name: 'video.mp4',
      type: 'video/mp4',
      size: 4,
    },
  ];
  const importedItems = picked.map((file, index) => ({
    id: `item-${index}`,
    name: file.name,
    mimeType: file.type,
    size: file.size,
    importedAt: `2024-01-0${index + 1}T00:00:00.000Z`,
    digest: `digest-${index}`,
  }));
  let importCallIndex = 0;
  const repository = {
    listItems: jest.fn(async () => []),
    getCustomOrder: jest.fn(async () => []),
    importBytes: jest.fn(async (input: unknown) => ({
      duplicate: false,
      item: importedItems[importCallIndex++],
      input,
    })),
    readBytes: jest.fn(async () => new Uint8Array()),
  };
  jest.mocked(pickMedia).mockResolvedValue(picked);
  jest.mocked(pickFileBytes).mockResolvedValue(new Uint8Array([1]));
  jest.mocked(getMediaDurationMs).mockResolvedValue(12_345);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let renderer!: ReactTestRenderer.ReactTestRenderer;

  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaInsetsContext.Provider
        value={{ top: 0, right: 0, bottom: 0, left: 0 }}
      >
        <VaultScreen
          session={{ repository } as never}
          onLock={jest.fn()}
          onSettings={jest.fn()}
          onOpen={jest.fn()}
        />
      </SafeAreaInsetsContext.Provider>,
    );
    await Promise.resolve();
  });

  await act(async () => {
    renderer.root
      .findByProps({ accessibilityLabel: 'Import Media' })
      .props.onPress();
    await Promise.resolve();
  });

  expect(getMediaDurationMs).toHaveBeenCalledTimes(1);
  expect(getMediaDurationMs).toHaveBeenCalledWith(picked[1].uri);
  expect(repository.importBytes.mock.calls[0][0]).not.toHaveProperty(
    'durationMs',
  );
  expect(repository.importBytes.mock.calls[1][0]).toMatchObject({
    name: 'video.mp4',
    durationMs: 12_345,
  });

  await act(async () => renderer.unmount());
  alert.mockRestore();
});
