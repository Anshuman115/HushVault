import { VaultRepository } from '../repositories/VaultRepository';
import { VaultItem } from '../repositories/manifestRepository';
import { StorageProvider } from './StorageProvider';

export async function syncItem(
  repository: VaultRepository,
  provider: StorageProvider,
  item: VaultItem,
): Promise<void> {
  const encryptedObject = await repository.readEncryptedObject(item.id);
  await provider.upload(item.id, encryptedObject, {
    mimeType: item.mimeType,
    size: String(item.size),
  });
}

export type SyncSummary = {
  succeeded: number;
  failed: number;
  firstError?: string;
};

export async function syncAllItems(
  repository: VaultRepository,
  provider: StorageProvider,
): Promise<SyncSummary> {
  return syncItems(repository, provider, await repository.listItems());
}

export async function syncItems(
  repository: VaultRepository,
  provider: StorageProvider,
  items: VaultItem[],
): Promise<SyncSummary> {
  const summary: SyncSummary = { succeeded: 0, failed: 0 };
  for (const item of items) {
    try {
      await syncItem(repository, provider, item);
      summary.succeeded += 1;
    } catch (error) {
      summary.failed += 1;
      if (!summary.firstError) {
        summary.firstError =
          error instanceof Error ? error.message : 'Sync failed';
      }
    }
  }
  return summary;
}

export async function syncPhotos(
  repository: VaultRepository,
  provider: StorageProvider,
): Promise<SyncSummary> {
  const items = (await repository.listItems()).filter(item =>
    item.mimeType.startsWith('image/'),
  );
  return syncItems(repository, provider, items);
}

export async function syncVideos(
  repository: VaultRepository,
  provider: StorageProvider,
  ids: string[],
): Promise<SyncSummary> {
  const selected = new Set(ids);
  const items = (await repository.listItems()).filter(
    item => item.mimeType.startsWith('video/') && selected.has(item.id),
  );
  return syncItems(repository, provider, items);
}
