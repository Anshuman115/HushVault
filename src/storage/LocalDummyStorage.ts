import {
  StorageMetadata,
  StorageObject,
  StorageProvider,
} from './StorageProvider';

export class LocalDummyStorage implements StorageProvider {
  readonly name = 'Local dummy storage';
  private readonly objects = new Map<string, StorageObject>();

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    if (this.objects.has(id)) {
      throw new Error('Object already exists');
    }
    this.objects.set(id, {
      id,
      bytes: bytes.slice(),
      metadata: { ...metadata },
    });
  }

  async download(id: string): Promise<Uint8Array> {
    const object = this.objects.get(id);
    if (!object) {
      throw new Error('Object was not found');
    }
    return object.bytes.slice();
  }

  async list(): Promise<string[]> {
    return [...this.objects.keys()].sort();
  }

  async delete(id: string): Promise<void> {
    if (!this.objects.delete(id)) {
      throw new Error('Object was not found');
    }
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    const object = this.objects.get(id);
    if (!object) {
      throw new Error('Object was not found');
    }
    object.metadata = { ...metadata };
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const object = this.objects.get(id);
    if (!object) {
      throw new Error('Object was not found');
    }
    return { ...object.metadata };
  }
}
