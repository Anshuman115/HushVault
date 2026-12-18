import { sortItems } from './galleryOrder';

type Named = { name: string };
type SearchableItem = Named & {
  id: string;
  size: number;
  takenAt: string;
  durationMs?: number | null;
};

/** Folders and items whose names contain the trimmed query, ignoring case; items newest first. */
export function searchLibrary<I extends SearchableItem, F extends Named>(
  query: string,
  items: I[],
  folders: F[],
): { folders: F[]; items: I[] } {
  const needle = query.trim().toLowerCase();
  if (!needle) return { folders: [], items: [] };
  const matches = (entry: Named) => entry.name.toLowerCase().includes(needle);
  return {
    folders: folders.filter(matches),
    items: sortItems(items.filter(matches), 'date-desc'),
  };
}
