import { dragSelection } from '../src/domain/dragSelection';

const ids = ['a', 'b', 'c', 'd', 'e'];

describe('dragSelection', () => {
  it('selects from the anchor forward to the current tile', () => {
    expect(dragSelection([], ids, 1, 3)).toEqual(['b', 'c', 'd']);
  });

  it('selects backward when the finger goes before the anchor', () => {
    expect(dragSelection([], ids, 3, 1)).toEqual(['b', 'c', 'd']);
  });

  it('shrinks when the finger returns toward the anchor', () => {
    const base = ['b'];
    expect(dragSelection(base, ids, 1, 4)).toEqual(['b', 'c', 'd', 'e']);
    expect(dragSelection(base, ids, 1, 2)).toEqual(['b', 'c']);
    expect(dragSelection(base, ids, 1, 1)).toEqual(['b']);
  });

  it('keeps what was selected before the drag', () => {
    expect(dragSelection(['e'], ids, 0, 1)).toEqual(['e', 'a', 'b']);
    expect(dragSelection(new Set(['b']), ids, 0, 2)).toEqual(['b', 'a', 'c']);
  });

  it('treats positions outside the gallery as its ends', () => {
    expect(dragSelection([], ids, 3, 9)).toEqual(['d', 'e']);
    expect(dragSelection([], ids, 1, -4)).toEqual(['a', 'b']);
    expect(dragSelection(['a'], [], 0, 2)).toEqual(['a']);
  });
});
