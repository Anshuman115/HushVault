/**
 * The selection while a finger drags from the anchor tile to the current one:
 * the ids selected before the drag plus every id between the two tiles, in gallery order.
 * Indexes outside the gallery count as its nearest end.
 */
export function dragSelection(
  baseIds: Iterable<string>,
  orderedIds: string[],
  anchorIndex: number,
  currentIndex: number,
): string[] {
  const last = orderedIds.length - 1;
  const clamp = (index: number) => Math.min(Math.max(index, 0), last);
  const from = clamp(Math.min(anchorIndex, currentIndex));
  const to = clamp(Math.max(anchorIndex, currentIndex));
  return [...new Set([...baseIds, ...orderedIds.slice(from, to + 1)])];
}
