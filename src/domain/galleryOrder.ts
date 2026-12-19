export const GALLERY_SORTS = [
  'date-asc',
  'date-desc',
  'name-asc',
  'name-desc',
  'size-asc',
  'size-desc',
  'duration-asc',
  'duration-desc',
  'custom',
] as const;

export type GallerySort = (typeof GALLERY_SORTS)[number];

type GalleryItem = {
  id: string;
  name: string;
  size: number;
  takenAt: string;
  durationMs?: number | null;
};

export function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function compareDates(left: string, right: string): number {
  const leftTime = Date.parse(left);
  const rightTime = Date.parse(right);
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) {
    return leftTime - rightTime;
  }
  return compareText(left, right);
}

function hasDuration(item: GalleryItem): boolean {
  return (
    typeof item.durationMs === 'number' && Number.isFinite(item.durationMs)
  );
}

export function sortItems<T extends GalleryItem>(
  items: T[],
  mode: GallerySort,
  customOrder?: string[],
): T[] {
  if (mode === 'custom' && !customOrder) return items.slice();

  const order = new Map((customOrder ?? []).map((id, index) => [id, index]));
  const descending = mode.endsWith('desc');
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      let comparison = 0;
      if (mode === 'custom') {
        const leftPlace = order.get(left.item.id);
        const rightPlace = order.get(right.item.id);
        // Items the custom order does not list yet come last, newest first.
        comparison =
          leftPlace === undefined && rightPlace === undefined
            ? -(
                compareDates(left.item.takenAt, right.item.takenAt) ||
                compareText(left.item.name, right.item.name)
              )
            : (leftPlace ?? Number.MAX_SAFE_INTEGER) -
              (rightPlace ?? Number.MAX_SAFE_INTEGER);
      } else if (mode.startsWith('date-')) {
        comparison =
          compareDates(left.item.takenAt, right.item.takenAt) ||
          compareText(left.item.name, right.item.name);
      } else if (mode.startsWith('name-')) {
        comparison = compareText(left.item.name, right.item.name);
      } else if (mode.startsWith('size-')) {
        comparison = left.item.size - right.item.size;
      } else if (mode.startsWith('duration-')) {
        const leftKnown = hasDuration(left.item);
        const rightKnown = hasDuration(right.item);
        if (leftKnown !== rightKnown) {
          return leftKnown ? -1 : 1;
        }
        if (leftKnown && rightKnown) {
          comparison = left.item.durationMs! - right.item.durationMs!;
        }
      }
      if (comparison !== 0 && descending) comparison *= -1;
      if (comparison === 0)
        comparison = compareText(left.item.id, right.item.id);
      return comparison || left.index - right.index;
    })
    .map(value => value.item);
}

/** `ids` with `id` swapped with its neighbour in `direction`, or null when `id` has no such neighbour. */
export function moveId(
  ids: string[],
  id: string,
  direction: -1 | 1,
): string[] | null {
  const index = ids.indexOf(id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= ids.length) return null;
  const moved = ids.slice();
  [moved[index], moved[next]] = [moved[next], moved[index]];
  return moved;
}

/** `ids` with `id` taken out and put back at `index`. */
export function moveIdTo(ids: string[], id: string, index: number): string[] {
  const moved = ids.filter(other => other !== id);
  moved.splice(index, 0, id);
  return moved;
}

/**
 * The index of the tile at (x, y) in a grid of `columns` tiles that sit `stride` apart, where y counts from the top of
 * the content. Below the last row the index runs past the last tile.
 */
export function gridIndexAt(
  x: number,
  y: number,
  columns: number,
  stride: number,
): number {
  const column = Math.min(Math.max(Math.floor(x / stride), 0), columns - 1);
  return Math.floor(y / stride) * columns + column;
}

/**
 * What to save when Custom is chosen and no custom order was saved yet, which is when `order` is still the order the
 * items were added in (`libraryIds`): the order on screen, `visibleOrder`. Null when there is nothing to save.
 */
export function seededOrder(
  order: string[],
  libraryIds: string[],
  visibleOrder: string[],
): string[] | null {
  if (
    order.length !== libraryIds.length ||
    order.some((id, index) => id !== libraryIds[index])
  )
    return null;
  const seeded = reorderVisible(order, visibleOrder);
  return seeded.some((id, index) => id !== order[index]) ? seeded : null;
}

export function reorderVisible(
  order: string[],
  visibleOrder: string[],
): string[] {
  const visible = new Set(visibleOrder);
  if (
    new Set(order).size !== order.length ||
    visible.size !== visibleOrder.length ||
    visibleOrder.some(id => !order.includes(id))
  )
    throw new Error('Invalid order');
  let index = 0;
  return order.map(id => (visible.has(id) ? visibleOrder[index++] : id));
}
