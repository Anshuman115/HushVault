import { bytesToBase64, textToBytes } from '../crypto/encoding';
import {
  createManifest,
  readManifest,
  writeManifest,
  VaultItem,
  VaultManifest,
  validateCustomOrder,
  validateDurationMs,
} from './manifestRepository';
import {
  digestBytes,
  createObjectEnvelope,
  decryptObject,
  encryptBytes,
  ObjectEnvelope,
} from '../crypto/vault';
import { secureRandomBytes } from '../crypto/random';
import { ImportValidation, validateImport } from '../domain/importValidation';
import type { EncryptedFileReference } from '../backup/autoPhotoBackup';
import type { CiphertextReference } from '../backup/contracts';

export interface PrivateFileSystem {
  ensureVault(): Promise<void>;
  writeTextAtomic(path: string, content: string): Promise<void>;
  readText(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  delete(path: string): Promise<void>;
  fileUri?(path: string): string;
}

export type ImportBytes = {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  durationMs?: number;
};

export type ImportResult = {
  duplicate: boolean;
  item: VaultItem;
};

type PersistedVaultItem = VaultItem & {
  revisionSequence?: number;
};

export class VaultRepository {
  private manifest: VaultManifest | null = null;
  private readonly manifestPath = 'manifest.vbx';

  constructor(
    private readonly files: PrivateFileSystem,
    private readonly vaultKey: Uint8Array,
  ) {}

  async initialise(): Promise<void> {
    await this.files.ensureVault();
    if (!(await this.files.exists(this.manifestPath))) {
      this.manifest = createManifest();
      await this.saveManifest();
      return;
    }
    this.manifest = await readManifest(
      JSON.parse(await this.files.readText(this.manifestPath)),
      this.vaultKey,
    );
  }

  async listItems(): Promise<VaultItem[]> {
    await this.ensureLoaded();
    return this.manifest!.items.slice().sort((a, b) =>
      b.importedAt.localeCompare(a.importedAt),
    );
  }

  async importBytes(input: ImportBytes): Promise<ImportResult> {
    if (input.durationMs !== undefined) {
      validateDurationMs(input.durationMs);
    }
    const validation = validateImport({
      uri: 'file://local',
      name: input.name,
      type: input.mimeType,
      size: input.bytes.length,
    });
    if (!validation.ok) throw new Error(validation.reason);
    await this.ensureLoaded();
    const digest = digestBytes(input.bytes);
    const existing = this.manifest!.items.find(item => item.digest === digest);
    if (existing) return { duplicate: true, item: existing };

    const id = this.newObjectId();
    const revisionSequence = (await this.getRevisionSequence()) + 1;
    const item: VaultItem = {
      id,
      name: input.name || 'Untitled media',
      mimeType: input.mimeType,
      size: input.bytes.length,
      importedAt: new Date().toISOString(),
      digest,
      revisionId: this.newRevisionId(id),
      ...({ revisionSequence } as Record<string, number>),
      ...(input.durationMs === undefined
        ? {}
        : { durationMs: input.durationMs }),
    };
    const object = await createObjectEnvelope(input.bytes, this.vaultKey, id);
    await this.files.writeTextAtomic(
      this.objectPath(id),
      JSON.stringify(object),
    );
    const previousItems = this.manifest!.items;
    const previousCustomOrder = this.manifest!.customOrder;
    this.manifest!.items = [...previousItems, item];
    if (previousCustomOrder) {
      this.manifest!.customOrder = [...previousCustomOrder, id];
    }
    try {
      await this.saveManifest();
    } catch (error) {
      this.manifest!.items = previousItems;
      this.manifest!.customOrder = previousCustomOrder;
      await this.files.delete(this.objectPath(id)).catch(() => undefined);
      throw error;
    }
    return { duplicate: false, item };
  }

  async readEncryptedObject(id: string): Promise<Uint8Array> {
    await this.ensureLoaded();
    if (!this.manifest!.items.some(item => item.id === id))
      throw new Error('Vault item was not found');
    return textToBytes(await this.files.readText(this.objectPath(id)));
  }

  async getRevisionSequence(): Promise<number> {
    await this.ensureLoaded();
    return Math.max(
      0,
      ...(this.manifest!.items as PersistedVaultItem[]).map(item =>
        Number.isSafeInteger(item.revisionSequence)
          ? (item.revisionSequence as number)
          : 0,
      ),
    );
  }

  async getEncryptedFileReferences(): Promise<EncryptedFileReference[]> {
    await this.ensureLoaded();
    return Promise.all(
      (this.manifest!.items as PersistedVaultItem[]).map(async item => {
        const revisionId = item.revisionId ?? item.id;
        const payload = await this.files.readText(this.objectPath(item.id));
        const bytes = textToBytes(payload);
        const uri = this.files.fileUri?.(this.objectPath(item.id));
        if (!uri)
          throw new Error('Background backup is unavailable on this device');
        return {
          sequence: item.revisionSequence ?? 0,
          itemId: item.id,
          revisionId,
          kind: item.mimeType.startsWith('image/') ? 'photo' : 'video',
          reason: 'import',
          ciphertext: {
            key: `objects/${item.id}`,
            uri,
            length: bytes.length,
            ciphertextDigest: digestBytes(bytes),
          },
        } as EncryptedFileReference;
      }),
    );
  }

  /**
   * Stores a destination-specific encrypted recovery snapshot. The native
   * worker receives only the resulting local ciphertext file reference.
   */
  async createEncryptedBackupSnapshot(
    connectionId: string,
    generation: number,
    references: ReadonlyArray<EncryptedFileReference>,
  ): Promise<CiphertextReference> {
    await this.ensureLoaded();
    if (!connectionId || !Number.isInteger(generation) || generation < 0)
      throw new Error('Background backup configuration is invalid');
    const snapshotMaterial = [
      connectionId,
      String(generation),
      ...references.map(reference => {
        const digest =
          'ciphertext' in reference
            ? reference.ciphertext.ciphertextDigest
            : reference.ciphertextDigest;
        return [
          reference.itemId,
          reference.revisionId,
          String(reference.sequence),
          digest,
        ].join(':');
      }),
    ].join('|');
    const snapshotId = digestBytes(textToBytes(snapshotMaterial))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '')
      .slice(0, 96);
    const snapshot = {
      version: 1,
      connectionId,
      generation,
      revisions: references.map(reference => ({
        sequence: reference.sequence,
        itemId: reference.itemId,
        revisionId: reference.revisionId,
        kind: reference.kind,
        reason: reference.reason,
        ciphertextDigest:
          'ciphertext' in reference
            ? reference.ciphertext.ciphertextDigest
            : reference.ciphertextDigest,
      })),
    };
    const envelope = await encryptBytes(
      textToBytes(JSON.stringify(snapshot)),
      this.vaultKey,
      `hushvault-backup-snapshot:${connectionId}:${generation}`,
    );
    const path = `backups/${snapshotId}.vbx`;
    const payload = JSON.stringify(envelope);
    const bytes = textToBytes(payload);
    await this.files.writeTextAtomic(path, payload);
    const uri = this.files.fileUri?.(path);
    if (!uri)
      throw new Error('Background backup is unavailable on this device');
    return {
      key: `snapshots/${snapshotId}`,
      uri,
      length: bytes.length,
      ciphertextDigest: digestBytes(bytes),
    };
  }

  async readBytes(id: string): Promise<Uint8Array> {
    await this.ensureLoaded();
    if (!this.manifest!.items.some(item => item.id === id))
      throw new Error('Vault item was not found');
    try {
      const object = JSON.parse(
        await this.files.readText(this.objectPath(id)),
      ) as ObjectEnvelope;
      return await decryptObject(object, this.vaultKey, id);
    } catch {
      throw new Error('Vault item could not be verified');
    }
  }

  async deleteItem(id: string): Promise<void> {
    await this.ensureLoaded();
    if (!this.manifest!.items.some(item => item.id === id))
      throw new Error('Vault item was not found');
    const previousItems = this.manifest!.items;
    const previousCustomOrder = this.manifest!.customOrder;
    this.manifest!.items = previousItems.filter(item => item.id !== id);
    if (previousCustomOrder) {
      this.manifest!.customOrder = previousCustomOrder.filter(
        itemId => itemId !== id,
      );
    }
    try {
      await this.saveManifest();
      await this.files.delete(this.objectPath(id));
    } catch (error) {
      this.manifest!.items = previousItems;
      this.manifest!.customOrder = previousCustomOrder;
      await this.saveManifest().catch(() => undefined);
      throw error;
    }
  }

  /**
   * Returns the persisted order, or the manifest insertion order for legacy
   * manifests that predate custom ordering.
   */
  async getCustomOrder(): Promise<string[]> {
    await this.ensureLoaded();
    return (
      this.manifest!.customOrder ?? this.manifest!.items.map(item => item.id)
    ).slice();
  }

  /** Persists a complete permutation of the current item IDs. */
  async setCustomOrder(order: string[]): Promise<void> {
    await this.ensureLoaded();
    const itemIds = this.manifest!.items.map(item => item.id);
    const next = validateCustomOrder(order, itemIds);
    if (!next) throw new Error('Custom order was not recognised');
    const previous = this.manifest!.customOrder;
    this.manifest!.customOrder = next;
    try {
      await this.saveManifest();
    } catch (error) {
      this.manifest!.customOrder = previous;
      throw error;
    }
  }

  /** Reorders only the supplied visible slots and preserves hidden slots. */
  async reorderVisible(visibleOrder: string[]): Promise<void> {
    await this.ensureLoaded();
    const current = await this.getCustomOrder();
    const visible = new Set(visibleOrder);
    if (
      visible.size !== visibleOrder.length ||
      visibleOrder.some(id => !current.includes(id))
    ) {
      throw new Error('Custom order was not recognised');
    }
    let nextVisible = 0;
    const next = current.map(id =>
      visible.has(id) ? visibleOrder[nextVisible++] : id,
    );
    await this.setCustomOrder(next);
  }

  async reorderVisibleItems(visibleOrder: string[]): Promise<void> {
    return this.reorderVisible(visibleOrder);
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.manifest) await this.initialise();
  }

  private async saveManifest(): Promise<void> {
    const envelope = await writeManifest(this.manifest!, this.vaultKey);
    await this.files.writeTextAtomic(
      this.manifestPath,
      JSON.stringify(envelope),
    );
  }

  private objectPath(id: string): string {
    return `objects/${id}.vbx`;
  }

  private newObjectId(): string {
    return bytesToBase64(secureRandomBytes(18))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
  }

  private newRevisionId(excludedId?: string): string {
    let revisionId = this.newObjectId();
    while (
      revisionId === excludedId ||
      this.manifest?.items.some(item => item.revisionId === revisionId)
    ) {
      revisionId = this.newObjectId();
    }
    return revisionId;
  }
}

export type { ImportValidation };
