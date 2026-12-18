export const GALLERY_COLUMN_OPTIONS = [3, 4, 5] as const;
export type GalleryColumns = (typeof GALLERY_COLUMN_OPTIONS)[number];

export const DEFAULT_GALLERY_COLUMNS: GalleryColumns = 3;

const SPREAD_SCALE = 1.15;
const PINCH_SCALE = 0.87;

export function parseGalleryColumns(value: unknown): GalleryColumns {
  return GALLERY_COLUMN_OPTIONS.includes(value as GalleryColumns)
    ? (value as GalleryColumns)
    : DEFAULT_GALLERY_COLUMNS;
}

/** One step per pinch: spreading makes tiles bigger (fewer columns), pinching in makes them smaller. */
export function columnsAfterPinch(
  columns: GalleryColumns,
  scale: number,
): GalleryColumns {
  const next =
    columns + (scale > SPREAD_SCALE ? -1 : scale < PINCH_SCALE ? 1 : 0);
  return GALLERY_COLUMN_OPTIONS.includes(next as GalleryColumns)
    ? (next as GalleryColumns)
    : columns;
}
