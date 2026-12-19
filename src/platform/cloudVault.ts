import { NativeModules, PermissionsAndroid } from 'react-native';
import { bytesToBase64 } from '../crypto/encoding';
import type { VaultConfig } from '../crypto/vault';
import type { RemovalResult } from '../domain/removalResult';
import { withSystemDialog } from './systemDialog';

export type StorageSpace = {
  key: string;
  type: 'gdrive' | 'r2' | 's3';
  label: string;
  /** Null when the account could not be reached. */
  freeBytes: number | null;
  /** The size limit of an R2 or S3 space; absent for Google Drive. */
  limitBytes?: number;
};

export type R2Values = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  limitBytes: number;
};

export type S3Values = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  limitBytes: number;
};

export type UploadStatus = {
  running: boolean;
  doneItems: number;
  totalItems: number;
  sentBytes: number;
  totalBytes: number;
  /** Ids of the active or last run, in upload order. */
  runIds: string[];
  /** Ids of run items already uploaded. */
  sentIds: string[];
  /** The items being sent now; empty between runs. */
  currentIds: string[];
  /** Bytes sent and total bytes of each current item, by id: sent / total is its progress. */
  itemProgress: Record<string, { sent: number; total: number }>;
  /** Names of items no storage space had room for. */
  noRoom: string[];
  stopped: boolean;
  error: string | null;
};

export type DownloadStatus = {
  receivedBytes: number;
  /** Zero or negative until the provider reports the size. */
  totalBytes: number;
};

type NativeCloudVault = {
  setSession(vaultKeyBase64: string, vaultConfigJson: string): Promise<void>;
  clearSession(): Promise<void>;
  findVaults(spaceKey: string): Promise<string[]>;
  openVault(vaultKeyBase64: string, vaultConfigJson: string): Promise<void>;
  publishVault(vaultKeyBase64: string, vaultConfigJson: string): Promise<void>;
  changeVaultPassword(
    vaultKeyBase64: string,
    vaultConfigJson: string,
  ): Promise<void>;
  publishCatalog(): Promise<void>;
  loadThumbnail(id: string): Promise<string>;
  listSpaces(): Promise<StorageSpace[]>;
  connectGoogleDrive(): Promise<StorageSpace | null>;
  connectR2(values: R2Values): Promise<StorageSpace>;
  connectS3(values: S3Values): Promise<StorageSpace>;
  setSpaceLimit(spaceKey: string, limitBytes: number): Promise<void>;
  disconnectSpace(spaceKey: string): Promise<void>;
  startUpload(ids: string[], spaceKey: string | null): Promise<void>;
  cancelUpload(): Promise<void>;
  uploadStatus(): Promise<UploadStatus>;
  acknowledgeUpload(): Promise<void>;
  downloadItem(id: string): Promise<void>;
  cancelDownload(): Promise<void>;
  downloadStatus(): Promise<DownloadStatus>;
  removeFromCloud(ids: string[]): Promise<RemovalResult>;
  deleteFromBoth(ids: string[]): Promise<RemovalResult>;
  cancelJob(): Promise<void>;
};

const native = NativeModules.CloudVault as NativeCloudVault;

// A catalog publish that is still running while the vault locks must keep the native session and its key.
let sessionGeneration = 0;
const publishing = new Set<Promise<void>>();

/** Gives the native side the vault key for uploads. The vault config becomes `vault.json` in the cloud. */
export function setCloudSession(vaultKey: Uint8Array, config: VaultConfig) {
  sessionGeneration += 1;
  return native.setSession(bytesToBase64(vaultKey), JSON.stringify(config));
}

export function clearCloudSession() {
  const generation = sessionGeneration;
  const wait =
    publishing.size === 0
      ? Promise.resolve()
      : Promise.all([...publishing]).then(() => undefined);
  return wait.then(() => {
    if (generation === sessionGeneration) return native.clearSession();
  });
}

/** The `vault.json` text of every HushVault vault in a connected account. */
export function findVaults(spaceKey: string) {
  return native.findVaults(spaceKey);
}

/**
 * New phone: reads the newest catalog of the connected accounts into the library as Cloud only items
 * and writes the vault config as `vault.json` to every connected account. [config] must be what [vaultKey] unlocked.
 */
export function openCloudVault(vaultKey: Uint8Array, config: VaultConfig) {
  return native.openVault(bytesToBase64(vaultKey), JSON.stringify(config));
}

/** Writes a changed vault config as `vault.json`, with the catalog, to every connected account; does nothing when none is connected. */
export function publishCloudVault(vaultKey: Uint8Array, config: VaultConfig) {
  return native.publishVault(bytesToBase64(vaultKey), JSON.stringify(config));
}

/**
 * Makes a config with a new password the native session's config and writes it as `vault.json` to every connected
 * account, then deletes the account's older `vault.json` versions so the old password stops opening the cloud copy.
 * Rejects while an upload runs.
 */
export function changeCloudVaultPassword(
  vaultKey: Uint8Array,
  config: VaultConfig,
) {
  return native.changeVaultPassword(
    bytesToBase64(vaultKey),
    JSON.stringify(config),
  );
}

/**
 * Sends the local catalog, with its folders, to every connected account after a folder edit. Does nothing
 * without a connected account or while an upload runs, whose own catalog write carries the edit.
 */
export function publishCatalog() {
  const request = native.publishCatalog();
  const settled = request.then(
    () => undefined,
    () => undefined,
  );
  publishing.add(settled);
  settled.then(() => publishing.delete(settled));
  return request;
}

const MAX_THUMBNAIL_LOADS = 4;
const resolvedThumbnails = new Map<string, string>();
const pendingThumbnails = new Map<string, Promise<string>>();
// Newest request last: it is popped first, because the newest tile is the one the user is looking at.
const thumbnailQueue: Array<{
  id: string;
  start: () => void;
  drop: () => void;
}> = [];
let activeThumbnailLoads = 0;

/** The resolved thumbnail URI of an item, or null when it has not loaded yet. */
export function cachedThumbnail(id: string) {
  return resolvedThumbnails.get(id) ?? null;
}

function pumpThumbnailQueue() {
  while (
    activeThumbnailLoads < MAX_THUMBNAIL_LOADS &&
    thumbnailQueue.length > 0
  ) {
    activeThumbnailLoads += 1;
    thumbnailQueue.pop()!.start();
  }
}

/** Downloads and decrypts the thumbnail of a Cloud only item and resolves its file URI. At most four native loads run at once. */
export function loadThumbnail(id: string) {
  const cached = resolvedThumbnails.get(id);
  if (cached) return Promise.resolve(cached);
  const existing = pendingThumbnails.get(id);
  if (existing) return existing;
  const request = new Promise<string>((resolve, reject) => {
    const start = () => {
      native
        .loadThumbnail(id)
        .then(
          uri => {
            resolvedThumbnails.set(id, uri);
            pendingThumbnails.delete(id);
            resolve(uri);
          },
          error => {
            pendingThumbnails.delete(id);
            reject(error);
          },
        )
        .finally(() => {
          activeThumbnailLoads -= 1;
          pumpThumbnailQueue();
        });
    };
    thumbnailQueue.push({
      id,
      start,
      drop: () => reject(new Error('Thumbnail request dropped')),
    });
  });
  pendingThumbnails.set(id, request);
  pumpThumbnailQueue();
  return request;
}

/** Drops the queued request of an item whose tile went away; a load that already started finishes. */
export function cancelThumbnail(id: string) {
  const index = thumbnailQueue.findIndex(entry => entry.id === id);
  if (index < 0) return;
  const [entry] = thumbnailQueue.splice(index, 1);
  pendingThumbnails.delete(id);
  entry.drop();
}

export function listSpaces() {
  return native.listSpaces();
}

/** Resolves the connected space, or null when the user cancelled Google sign-in. */
export function connectGoogleDrive() {
  return withSystemDialog(() => native.connectGoogleDrive());
}

/** Checks the keys against the bucket, then resolves the connected space. Rejects with a user-readable message when Cloudflare refuses them. */
export function connectR2(values: R2Values) {
  return native.connectR2(values);
}

/** Checks the keys against the bucket of an S3-compatible provider, then resolves the connected space. Rejects with a user-readable message when the endpoint is not https or the provider refuses the keys. */
export function connectS3(values: S3Values) {
  return native.connectS3(values);
}

/** Sets the size limit of an R2 or S3 space, which changes its free space. */
export function setSpaceLimit(spaceKey: string, limitBytes: number) {
  return native.setSpaceLimit(spaceKey, limitBytes);
}

export function disconnectSpace(spaceKey: string) {
  return native.disconnectSpace(spaceKey);
}

/**
 * Uploads the Phone only items among `ids`; other items are left alone. They go to the space `spaceKey`,
 * or to the one with the most free space when it is null. Rejects while a run is active.
 */
export async function startUpload(ids: string[], spaceKey: string | null) {
  await withSystemDialog(() =>
    PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    ),
  );
  return native.startUpload(ids, spaceKey);
}

export function cancelUpload() {
  return native.cancelUpload();
}

/** After a run ends this keeps returning its summary until acknowledgeUpload. */
export function uploadStatus() {
  return native.uploadStatus();
}

export function acknowledgeUpload() {
  return native.acknowledgeUpload();
}

/** Resolves when the item is on the phone again; rejects on failure or after cancelDownload. */
export function downloadItem(id: string) {
  return native.downloadItem(id);
}

export function cancelDownload() {
  return native.cancelDownload();
}

export function downloadStatus() {
  return native.downloadStatus();
}

/** Deletes the cloud copy of Phone and cloud items; they stay on the phone. Rejects while an upload runs. Reports `removeFromCloud` progress. */
export function removeFromCloud(ids: string[]) {
  return native.removeFromCloud(ids);
}

/** Deletes items from the cloud when they are there and from the phone. Rejects while an upload runs. Reports `delete` progress. */
export function deleteFromBoth(ids: string[]) {
  return native.deleteFromBoth(ids);
}

/** Stops the running removal or delete before its next chunk of items; the chunks it finished stay done. */
export function cancelJob() {
  return native.cancelJob();
}
