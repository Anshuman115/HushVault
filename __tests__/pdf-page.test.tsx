import React from 'react';
import { FlatList } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PdfPage } from '../src/components/PdfPage';
import { LockedContext } from '../src/components/useLocked';
import type { LibraryItem } from '../src/platform/localLibrary';
import * as library from './support/fakeLocalLibrary';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/platform/localLibrary', () =>
  require('./support/fakeLocalLibrary'),
);

const item = { id: 'd', name: 'lease.pdf' } as LibraryItem;

function page(locked: boolean, onZoomChange: (zoomed: boolean) => void) {
  return (
    <LockedContext.Provider value={locked}>
      <PdfPage
        item={item}
        width={400}
        height={800}
        onTap={jest.fn()}
        onZoomChange={onZoomChange}
        onFail={jest.fn()}
      />
    </LockedContext.Provider>
  );
}

beforeEach(() => {
  library.openPdf.mockResolvedValue([
    { w: 600, h: 800 },
    { w: 600, h: 800 },
  ]);
});

afterEach(() => jest.restoreAllMocks());

async function open(ui: React.ReactElement) {
  const view = render(ui);
  await act(async () => undefined);
  return view;
}

test('a lock and unlock reopen the PDF at the scroll position the reader left', async () => {
  const scrollToOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
  const onZoomChange = jest.fn();
  const view = await open(page(false, onZoomChange));
  fireEvent(screen.UNSAFE_getByType(FlatList), 'scroll', {
    nativeEvent: { contentOffset: { x: 0, y: 340 } },
  });

  view.rerender(page(true, onZoomChange));
  expect(screen.UNSAFE_queryByType(FlatList)).toBeNull();
  await act(async () => view.rerender(page(false, onZoomChange)));
  fireEvent(screen.UNSAFE_getByType(FlatList), 'contentSizeChange', 400, 1000);

  expect(library.openPdf).toHaveBeenCalledTimes(2);
  expect(scrollToOffset).toHaveBeenLastCalledWith({
    offset: 340,
    animated: false,
  });
});

test('a parent that passes a new zoom callback every render is not told about the zoom again', async () => {
  const first = jest.fn();
  const view = await open(page(false, first));
  expect(first).toHaveBeenCalledTimes(1);
  expect(first).toHaveBeenCalledWith(false);

  const second = jest.fn();
  view.rerender(page(false, second));

  expect(second).not.toHaveBeenCalled();
});
