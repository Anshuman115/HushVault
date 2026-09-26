import { routeRevision } from '../src/backup/policy';
import type { DestinationEpoch, RevisionEvent } from '../src/backup/contracts';

const epoch: DestinationEpoch = {
  connectionId: 'connection-new',
  startsAfter: 10,
};
const photoImport: RevisionEvent = {
  sequence: 10,
  itemId: 'item-photo',
  revisionId: 'revision-photo-1',
  kind: 'photo',
  reason: 'import',
};

test('routes photos only after the destination epoch boundary', () => {
  expect(
    routeRevision({ ...photoImport, sequence: 9 }, epoch, false),
  ).toBeNull();
  expect(routeRevision(photoImport, epoch, false)).toBeNull();
  expect(routeRevision({ ...photoImport, sequence: 11 }, epoch, false)).toBe(
    'connection-new',
  );
});

test('routes a photo edit after the boundary but not before it', () => {
  const edit = {
    ...photoImport,
    revisionId: 'revision-photo-2',
    reason: 'edit' as const,
  };

  expect(routeRevision({ ...edit, sequence: 10 }, epoch, false)).toBeNull();
  expect(routeRevision({ ...edit, sequence: 12 }, epoch, false)).toBe(
    'connection-new',
  );
});

test('routes videos only when the exact revision was selected', () => {
  const video: RevisionEvent = {
    sequence: 12,
    itemId: 'item-video',
    revisionId: 'revision-video-1',
    kind: 'video',
    reason: 'import',
  };

  expect(routeRevision(video, epoch, false)).toBeNull();
  expect(routeRevision(video, epoch, true)).toBe('connection-new');
  expect(
    routeRevision(
      { ...video, revisionId: 'revision-video-2', reason: 'edit' },
      epoch,
      false,
    ),
  ).toBeNull();
});
