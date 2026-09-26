import {
  selectVideoRevisions,
  VideoRevision,
} from '../src/backup/videoSelection';

describe('selectVideoRevisions', () => {
  test('selects only exact video revisions from mixed selections', () => {
    const items: VideoRevision[] = [
      { id: 'v', revisionId: 'r1', kind: 'video' },
      { id: 'p', revisionId: 'r1', kind: 'photo' },
    ];

    expect(selectVideoRevisions(items, ['v', 'p'])).toEqual([items[0]]);
  });

  test('deduplicates selected revisions by item ID', () => {
    const items: VideoRevision[] = [
      { id: 'v1', revisionId: 'r1', kind: 'video' },
      { id: 'v2', revisionId: 'r1', kind: 'video' },
    ];

    expect(selectVideoRevisions(items, ['v1', 'v1', 'v2', 'v1'])).toEqual(
      items,
    );
  });

  test('does not authorize a later revision with the same item ID', () => {
    const firstRevision: VideoRevision = {
      id: 'v1',
      revisionId: 'r1',
      kind: 'video',
    };
    const laterRevision: VideoRevision = {
      id: 'v1',
      revisionId: 'r2',
      kind: 'video',
    };

    expect(
      selectVideoRevisions([firstRevision, laterRevision], ['v1']),
    ).toEqual([firstRevision]);
  });

  test('ignores unknown IDs and photos', () => {
    const items: VideoRevision[] = [
      { id: 'p1', revisionId: 'r1', kind: 'photo' },
      { id: 'v1', revisionId: 'r1', kind: 'video' },
    ];

    expect(selectVideoRevisions(items, ['missing', 'p1'])).toEqual([]);
  });

  test('returns an empty result for empty inputs', () => {
    expect(selectVideoRevisions([], [])).toEqual([]);
  });
});
