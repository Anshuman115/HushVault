import {
  gridIndexAt,
  moveId,
  moveIdTo,
  reorderVisible,
  seededOrder,
  sortItems,
} from '../src/domain/galleryOrder';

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
      'c',
      'b',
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

  test('breaks date ties by name, reversing with the direction', () => {
    const day = '2023-01-05T00:00:00.000Z';
    const tied = [
      { ...items[0], id: 'r', name: 'IMG-20230105-WA0002.jpg', takenAt: day },
      { ...items[1], id: 's', name: 'IMG-20230105-WA0001.jpg', takenAt: day },
    ];
    expect(sortItems(tied, 'date-asc').map(item => item.id)).toEqual([
      's',
      'r',
    ]);
    expect(sortItems(tied, 'date-desc').map(item => item.id)).toEqual([
      'r',
      's',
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

  test('custom mode puts items missing from the custom order last, newest first', () => {
    const [a, b, c] = [
      { id: 'a', name: 'a', size: 1, takenAt: '2024-01-01T00:00:00Z' },
      { id: 'b', name: 'b', size: 1, takenAt: '2024-02-01T00:00:00Z' },
      { id: 'c', name: 'c', size: 1, takenAt: '2024-03-01T00:00:00Z' },
    ];
    expect(sortItems([a, b, c], 'custom', ['a']).map(item => item.id)).toEqual([
      'a',
      'c',
      'b',
    ]);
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

describe('moveIdTo', () => {
  test('puts an id at an index, forward or back, without changing the input', () => {
    const ids = ['a', 'b', 'c', 'd'];

    expect(moveIdTo(ids, 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveIdTo(ids, 'd', 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveIdTo(ids, 'b', 3)).toEqual(['a', 'c', 'd', 'b']);
    expect(moveIdTo(ids, 'c', 2)).toEqual(ids);
    expect(ids).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('gridIndexAt', () => {
  // Tiles 100 apart, 3 to a row.
  test('finds the tile under a point, counting rows from the top of the content', () => {
    expect(gridIndexAt(5, 5, 3, 100)).toBe(0);
    expect(gridIndexAt(105, 5, 3, 100)).toBe(1);
    expect(gridIndexAt(299, 99, 3, 100)).toBe(2);
    expect(gridIndexAt(5, 100, 3, 100)).toBe(3);
    expect(gridIndexAt(250, 2050, 3, 100)).toBe(62);
  });

  test('keeps the column inside the grid and runs on below the rows', () => {
    expect(gridIndexAt(-20, 5, 3, 100)).toBe(0);
    expect(gridIndexAt(900, 5, 3, 100)).toBe(2);
    expect(gridIndexAt(5, 1000, 4, 100)).toBe(40);
  });
});

describe('seededOrder', () => {
  test('is the order on screen while the saved order is still the order items were added in', () => {
    expect(
      seededOrder(['a', 'b', 'c'], ['a', 'b', 'c'], ['c', 'a', 'b']),
    ).toEqual(['c', 'a', 'b']);
  });

  test('keeps hidden items in their places', () => {
    expect(
      seededOrder(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'], ['d', 'b']),
    ).toEqual(['a', 'd', 'c', 'b']);
  });

  test('is null for a saved custom order and when the screen already shows the order', () => {
    expect(seededOrder(['b', 'a'], ['a', 'b'], ['a', 'b'])).toBeNull();
    expect(seededOrder(['a', 'b'], ['a', 'b'], ['a', 'b'])).toBeNull();
  });
});
