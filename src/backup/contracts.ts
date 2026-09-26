export type RevisionEvent = {
  sequence: number;
  itemId: string;
  revisionId: string;
  kind: 'photo' | 'video';
  reason: 'import' | 'edit';
};

export type DestinationEpoch = {
  connectionId: string;
  startsAfter: number;
};

export type CiphertextReference = {
  key: string;
  uri: string;
  length: number;
  ciphertextDigest: string;
};

export type PreparedBatch = {
  id: string;
  connectionId: string;
  generation: number;
  blobs: CiphertextReference[];
  snapshot: CiphertextReference;
};

export type BackupJobStatus = {
  id: string;
  state: string;
};

export interface NativeBackupQueueFacade {
  enqueue(batch: PreparedBatch): Promise<void>;
  cancel(connectionId: string): Promise<void>;
  status(): Promise<BackupJobStatus[]>;
}
