export type RestoredRevision = {
  vaultId: string;
  itemId: string;
  revisionId: string;
  digest: string;
  sourceId: string;
};

export function mergeRevisions(
  existing: RestoredRevision[],
  incoming: RestoredRevision[],
): RestoredRevision[] {
  const result = new Map<string, RestoredRevision>();
  for (const revision of [...existing, ...incoming]) {
    const key = JSON.stringify([
      revision.vaultId,
      revision.itemId,
      revision.revisionId,
    ]);
    const previous = result.get(key);
    if (previous && previous.digest !== revision.digest)
      throw new Error('corrupt revision');
    if (!previous) result.set(key, revision);
  }
  return [...result.values()];
}
