export type VideoRevision = {
  id: string;
  revisionId: string;
  kind: 'photo' | 'video';
};

export function selectVideoRevisions(
  items: VideoRevision[],
  ids: string[],
): VideoRevision[] {
  const selected = new Set(ids);
  const seen = new Set<string>();
  return items.filter(item => {
    if (item.kind !== 'video' || !selected.has(item.id) || seen.has(item.id))
      return false;
    seen.add(item.id);
    return true;
  });
}
