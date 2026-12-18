import { searchLibrary } from '../src/domain/search';

const item = (id: string, name: string, takenAt: string) => ({
  id,
  name,
  size: 1,
  takenAt,
});

describe('searchLibrary', () => {
  const items = [
    item('a', 'Beach.jpg', '2024-01-01T00:00:00Z'),
    item('b', 'beach day.mp4', '2024-03-01T00:00:00Z'),
    item('c', 'Cat.jpg', '2024-02-01T00:00:00Z'),
  ];
  const folders = [{ name: 'Beach trip' }, { name: 'Pets' }];

  it('matches names case-insensitively, items newest first', () => {
    const found = searchLibrary('  BEACH ', items, folders);
    expect(found.folders).toEqual([{ name: 'Beach trip' }]);
    expect(found.items.map(i => i.id)).toEqual(['b', 'a']);
  });

  it('matches substrings', () => {
    expect(searchLibrary('at', items, folders).items.map(i => i.id)).toEqual([
      'c',
    ]);
  });

  it('returns nothing for an empty query', () => {
    expect(searchLibrary('   ', items, folders)).toEqual({
      folders: [],
      items: [],
    });
  });
});
