import { moveId, reorderVisible, sortItems } from '../src/domain/galleryOrder';

const items = [
  {
    id: 'b',
    name: 'Beta',
    size: 20,
    takenAt: '2024-01-02T00:00:00.000Z',
    durationMs: 2000,
  },
  {
    id: 'a',
    name: 'Alpha',
    size: 10,
    takenAt: '2024-01-01T00:00:00.000Z',
    durationMs: 1000,
  },
  {
    id: 'c',
    name: 'Gamma',
    size: 20,
    takenAt: '2024-01-02T00:00:00.000Z',
    durationMs: undefined,
  },
];

describe('sortItems', () => {
  test('sorts imported dates in both directions', () => {
    expect(sortItems(items, 'date-asc').map(item => item.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortItems(items, 'date-desc').map(item => item.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });

  test('sorts names in both directions', () => {
    expect(sortItems(items, 'name-asc').map(item => item.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortItems(items, 'name-desc').map(item => item.id)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  test('sorts sizes in both directions with ID tie breaks', () => {
    expect(sortItems(items, 'size-asc').map(item => item.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortItems(items, 'size-desc').map(item => item.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });

  test('sorts durations in both directions and puts missing values last', () => {
    expect(sortItems(items, 'duration-asc').map(item => item.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortItems(items, 'duration-desc').map(item => item.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  test('uses ascending item IDs for equal comparator values', () => {
    const tied = [
      { ...items[0], id: 'z', name: 'Same' },
      { ...items[1], id: 'x', name: 'Same' },
      { ...items[2], id: 'y', name: 'Same', size: 10 },
    ];
    expect(sortItems(tied, 'name-asc').map(item => item.id)).toEqual([
      'x',
      'y',
      'z',
    ]);
  });

  test('custom mode follows the supplied custom order', () => {
    expect(
      sortItems([items[0], items[1], items[2]], 'custom', ['c', 'a', 'b']).map(
        item => item.id,
      ),
    ).toEqual(['c', 'a', 'b']);
  });

  test('custom mode preserves the current order without a saved order', () => {
    expect(
      sortItems([items[0], items[1], items[2]], 'custom').map(item => item.id),
    ).toEqual(['b', 'a', 'c']);
  });
});

describe('reorderVisible', () => {
  test('reorders only visible slots and leaves hidden items in place', () => {
    expect(reorderVisible(['p1', 'v1', 'p2', 'v2'], ['v2', 'v1'])).toEqual([
      'p1',
      'v2',
      'p2',
      'v1',
    ]);
  });

  test('supports empty full and visible orders', () => {
    expect(reorderVisible([], [])).toEqual([]);
    expect(reorderVisible(['a', 'b'], [])).toEqual(['a', 'b']);
    expect(reorderVisible(['a', 'b'], ['b', 'a'])).toEqual(['b', 'a']);
  });

  test('rejects duplicate or unknown visible IDs', () => {
    expect(() => reorderVisible(['a', 'b'], ['a', 'a'])).toThrow(
      'Invalid order',
    );
    expect(() => reorderVisible(['a', 'b'], ['c'])).toThrow('Invalid order');
    expect(() => reorderVisible(['a', 'a'], ['a'])).toThrow('Invalid order');
  });
});

describe('moveId', () => {
  test('swaps an id with its neighbour without changing the input', () => {
    const ids = ['a', 'b', 'c'];

    expect(moveId(ids, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveId(ids, 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(ids).toEqual(['a', 'b', 'c']);
  });

  test('has no move past either end or for an unknown id', () => {
    expect(moveId(['a', 'b'], 'a', -1)).toBeNull();
    expect(moveId(['a', 'b'], 'b', 1)).toBeNull();
    expect(moveId(['a', 'b'], 'z', 1)).toBeNull();
  });
});
