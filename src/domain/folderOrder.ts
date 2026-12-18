import { compareDates, compareText } from './galleryOrder';

export const FOLDER_ARRANGEMENTS = [
  'custom',
  'name',
  'newest',
  'items',
] as const;

export type FolderArrangement = (typeof FOLDER_ARRANGEMENTS)[number];

type Arrangeable = {
  name: string;
  count: number;
  /** The most recent item of the folder; null for an empty folder. */
  newest: { takenAt: string } | null;
};

/** `custom` keeps the given order, which is the catalog's. */
export function arrangeFolders<T extends Arrangeable>(
  folders: T[],
  arrangement: FolderArrangement,
): T[] {
  const compare = {
    custom: () => 0,
    name: (left: T, right: T) =>
      compareText(left.name.toLowerCase(), right.name.toLowerCase()),
    newest: (left: T, right: T) =>
      left.newest && right.newest
        ? compareDates(right.newest.takenAt, left.newest.takenAt)
        : Number(!left.newest) - Number(!right.newest),
    items: (left: T, right: T) => right.count - left.count,
  }[arrangement];
  return folders.slice().sort(compare);
}
