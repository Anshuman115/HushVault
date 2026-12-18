/** An edit of folder membership; `move` takes `ids` out of `source` and puts them in `target`. */
export type FolderEdit =
  | { kind: 'add'; target: string; ids: string[] }
  | { kind: 'remove'; source: string; ids: string[] }
  | { kind: 'move'; source: string; target: string; ids: string[] };

type Membership = { id: string; itemIds: string[] };

/** The edits, in order, that bring the folders back to the membership they had before `edit`. */
export function undoEdits(
  folders: Membership[],
  edit: FolderEdit,
): FolderEdit[] {
  const itemsOf = (id: string) =>
    folders.find(folder => folder.id === id)!.itemIds;
  const undo: FolderEdit[] = [];
  if (edit.kind !== 'add') {
    const was = itemsOf(edit.source);
    undo.push({
      kind: 'add',
      target: edit.source,
      ids: edit.ids.filter(id => was.includes(id)),
    });
  }
  if (edit.kind !== 'remove') {
    const was = itemsOf(edit.target);
    undo.push({
      kind: 'remove',
      source: edit.target,
      ids: edit.ids.filter(id => !was.includes(id)),
    });
  }
  return undo.filter(step => step.ids.length > 0);
}
