import { mergeRevisions, RestoredRevision } from './destinationHistory';

export type RestoreSource = {
  id: string;
  vaultId: string;
  revisions: RestoredRevision[];
  available?: boolean;
};

export type RestoreCommit = {
  revisions: RestoredRevision[];
  partial: boolean;
};

export class RestoreSession {
  private readonly sources = new Map<string, RestoreSource>();
  private finished = false;

  async addSource(source: RestoreSource): Promise<void> {
    this.ensureOpen();
    if (!source.id || !source.vaultId)
      throw new Error('invalid restore source');
    if (source.revisions.some(revision => revision.vaultId !== source.vaultId))
      throw new Error('restore source lineage mismatch');
    this.sources.set(source.id, source);
  }

  async commit(acceptPartial: boolean): Promise<RestoreCommit> {
    this.ensureOpen();
    if (!this.sources.size) throw new Error('no restore source selected');
    const sourceList = [...this.sources.values()];
    const partial = sourceList.some(source => source.available === false);
    if (partial && !acceptPartial)
      throw new Error('partial restore requires confirmation');
    const revisions = sourceList.reduce<RestoredRevision[]>(
      (all, source) => mergeRevisions(all, source.revisions),
      [],
    );
    this.finished = true;
    return { revisions, partial };
  }

  async cancel(): Promise<void> {
    this.ensureOpen();
    this.sources.clear();
    this.finished = true;
  }

  private ensureOpen(): void {
    if (this.finished) throw new Error('restore session is closed');
  }
}
