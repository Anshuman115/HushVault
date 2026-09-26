export type StorageMetadata = Record<string, string>;

export type StorageObject = {
  id: string;
  bytes: Uint8Array;
  metadata: StorageMetadata;
};

export interface StorageProvider {
  readonly name: string;
  upload(
    id: string,
    bytes: Uint8Array,
    metadata?: StorageMetadata,
  ): Promise<void>;
  download(id: string): Promise<Uint8Array>;
  list(): Promise<string[]>;
  delete(id: string): Promise<void>;
  setMetadata(id: string, metadata: StorageMetadata): Promise<void>;
  getMetadata(id: string): Promise<StorageMetadata>;
}
