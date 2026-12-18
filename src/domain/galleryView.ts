import { GALLERY_SORTS, GallerySort } from './galleryOrder';

export const TYPE_FILTERS = ['all', 'photo', 'video', 'document'] as const;
export type TypeFilter = (typeof TYPE_FILTERS)[number];

export const STATE_FILTERS = [
  'any',
  'onPhone',
  'uploaded',
  'cloudOnly',
] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];

/** How a gallery shows its items; each folder and All items remember their own. */
export type GalleryView = {
  type: TypeFilter;
  state: StateFilter;
  sort: GallerySort;
};

export const DEFAULT_VIEW: GalleryView = {
  type: 'all',
  state: 'any',
  sort: 'date-desc',
};

/** What a gallery lists: every item, the favourite items, or the items of one folder. */
export type GalleryScope =
  | { kind: 'all' }
  | { kind: 'favourites' }
  | { kind: 'folder'; id: string };

/** The key a gallery's view is remembered under: `all`, `favourites` or the folder id. */
export function viewKey(scope: GalleryScope): string {
  switch (scope.kind) {
    case 'all':
      return 'all';
    case 'favourites':
      return 'favourites';
    case 'folder':
      return scope.id;
  }
}

type Viewable = {
  kind: 'photo' | 'video' | 'document';
  state: 'onPhone' | 'uploaded' | 'cloudOnly';
};

export function filterItems<T extends Viewable>(
  items: T[],
  view: GalleryView,
): T[] {
  return items.filter(
    item =>
      (view.type === 'all' || item.kind === view.type) &&
      (view.state === 'any' || item.state === view.state),
  );
}

function pick<T extends string>(
  allowed: readonly T[],
  value: unknown,
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Stored views with every field checked; anything else falls back to its default. */
export function parseViews(value: unknown): Record<string, GalleryView> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return {};
  const views: Record<string, GalleryView> = {};
  for (const [key, raw] of Object.entries(value)) {
    const view = (
      typeof raw === 'object' && raw !== null ? raw : {}
    ) as Partial<Record<keyof GalleryView, unknown>>;
    views[key] = {
      type: pick(TYPE_FILTERS, view.type, DEFAULT_VIEW.type),
      state: pick(STATE_FILTERS, view.state, DEFAULT_VIEW.state),
      sort: pick(GALLERY_SORTS, view.sort, DEFAULT_VIEW.sort),
    };
  }
  return views;
}
