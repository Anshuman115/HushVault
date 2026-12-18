import { storageSummary } from '../src/domain/storageSummary';
import type { LibraryItem } from '../src/platform/localLibrary';

const item = (
  id: string,
  size: number,
  state: LibraryItem['state'],
  spaceLabel: string | null = null,
): LibraryItem => ({
  id,
  name: id,
  favourite: false,
  rotation: 0,
  kind: 'photo',
  mimeType: 'image/jpeg',
  size,
  takenAt: '2024-01-01T00:00:00.000Z',
  fileUri: `file:///${id}`,
  thumbUri: null,
  state,
  spaceLabel,
  spaceConnected: false,
});

test('sums phone items and each catalogued storage space', () => {
  expect(
    storageSummary([
      item('phone', 10, 'onPhone'),
      item('uploaded', 20, 'uploaded', 'Space B'),
      item('uploaded-phone', 30, 'uploaded', 'Space A'),
      item('cloud-only', 40, 'cloudOnly', 'Space B'),
    ]),
  ).toEqual({
    phone: { bytes: 60, count: 3 },
    spaces: [
      { label: 'Space A', bytes: 30, count: 1 },
      { label: 'Space B', bytes: 60, count: 2 },
    ],
  });
});
