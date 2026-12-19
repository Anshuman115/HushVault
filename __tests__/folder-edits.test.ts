import { undoEdits } from '../src/domain/folderEdits';

const folders = [
  { id: 'trips', itemIds: ['a', 'b'] },
  { id: 'pets', itemIds: ['b', 'c'] },
];

describe('undoEdits', () => {
  test('Add is undone by removing only the items that were not already in the target', () => {
    expect(
      undoEdits(folders, { kind: 'add', target: 'pets', ids: ['a', 'b', 'd'] }),
    ).toEqual([{ kind: 'remove', source: 'pets', ids: ['a', 'd'] }]);
  });

  test('Remove is undone by adding back the items that were in the folder', () => {
    expect(
      undoEdits(folders, { kind: 'remove', source: 'trips', ids: ['a', 'x'] }),
    ).toEqual([{ kind: 'add', target: 'trips', ids: ['a'] }]);
  });

  test('Move is undone by adding the items back to the source and removing from the target only those that were not there', () => {
    expect(
      undoEdits(folders, {
        kind: 'move',
        source: 'trips',
        target: 'pets',
        ids: ['a', 'b'],
      }),
    ).toEqual([
      { kind: 'add', target: 'trips', ids: ['a', 'b'] },
      { kind: 'remove', source: 'pets', ids: ['a'] },
    ]);
  });

  test('an edit that changed nothing has nothing to undo', () => {
    expect(
      undoEdits(folders, { kind: 'add', target: 'pets', ids: ['b', 'c'] }),
    ).toEqual([]);
  });
});
