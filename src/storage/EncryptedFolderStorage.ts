import { StorageMetadata, StorageProvider } from './StorageProvider';

export type FolderStorageFileSystem = {
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  writeText(path: string, text: string): Promise<void>;
  readBytes(path: string): Promise<Uint8Array>;
  readText(path: string): Promise<string>;
  list(directory: string): Promise<string[]>;
  remove(path: string): Promise<void>;
};

export type EncryptedFolderConfig = { directory: string };

const METADATA_SUFFIX = '.meta.json';

function filePath(directory: string, name: string): string {
  if (!directory || !name || name.includes('/') || name.includes('..'))
    throw new Error('Unsafe encrypted folder path');
  return `${directory.replace(/\/+$/, '')}/${name}`;
}

export class EncryptedFolderStorage implements StorageProvider {
  readonly name = 'Encrypted folder export';
  readonly setupHint =
    'Choose a folder where HushVault can save encrypted backup objects.';

  constructor(
    readonly config: EncryptedFolderConfig,
    private readonly files: FolderStorageFileSystem,
  ) {}

  private hasDirectory(): boolean {
    return Boolean(this.config.directory);
  }

  private notReady(): never {
    throw new Error(`${this.name} is not connected. ${this.setupHint}`);
  }

  private ensureReady(): void {
    if (!this.hasDirectory()) this.notReady();
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasDirectory() ? 'boundary-only' : 'needs-credentials';
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    this.ensureReady();
    await this.files.writeBytes(filePath(this.config.directory, id), bytes);
    await this.setMetadata(id, metadata);
  }

  async download(id: string): Promise<Uint8Array> {
    this.ensureReady();
    return this.files.readBytes(filePath(this.config.directory, id));
  }

  async list(): Promise<string[]> {
    this.ensureReady();
    return (await this.files.list(this.config.directory))
      .filter(name => !name.endsWith(METADATA_SUFFIX))
      .sort();
  }

  async delete(id: string): Promise<void> {
    this.ensureReady();
    await this.files.remove(filePath(this.config.directory, id));
    await this.files
      .remove(filePath(this.config.directory, `${id}${METADATA_SUFFIX}`))
      .catch(() => undefined);
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    this.ensureReady();
    await this.files.writeText(
      filePath(this.config.directory, `${id}${METADATA_SUFFIX}`),
      JSON.stringify(metadata),
    );
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    this.ensureReady();
    return JSON.parse(
      await this.files.readText(
        filePath(this.config.directory, `${id}${METADATA_SUFFIX}`),
      ),
    ) as StorageMetadata;
  }
}
