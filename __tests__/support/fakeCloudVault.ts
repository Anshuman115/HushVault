import type { VaultConfig } from '../../src/crypto/vault';
import type {
  DownloadStatus,
  StorageSpace,
  UploadStatus,
} from '../../src/platform/cloudVault';
import {
  dropItem,
  markDownloaded,
  markOnPhone,
  markUploaded,
  onPhoneIds,
} from './fakeLocalLibrary';

// In-memory stand-in for the native CloudVault module. Mock the facade with
// jest.mock('../src/platform/cloudVault', () => require('./support/fakeCloudVault')).
// Uploads move only when a test calls finishUploads, so progress can be observed.

const idle: UploadStatus = {
  running: false,
  doneItems: 0,
  totalItems: 0,
  sentBytes: 0,
  totalBytes: 0,
  noRoom: [],
  stopped: false,
  error: null,
};

let spaces: StorageSpace[] = [];
let nextConnect: StorageSpace | null = null;
let nextConnectError: Error | null = null;
let status: UploadStatus = idle;
let queue: string[] = [];
let download: {
  id: string;
  finish: () => void;
  fail: (error: Error) => void;
} | null = null;
let downloadProgress: DownloadStatus = { receivedBytes: 0, totalBytes: 0 };
let vaults = new Map<string, string[]>();
let opened: { vaultKey: Uint8Array; config: VaultConfig } | null = null;
let published: { vaultKey: Uint8Array; config: VaultConfig } | null = null;
let thumbnailRequests: string[] = [];

export function resetCloud() {
  vaults = new Map();
  opened = null;
  published = null;
  nextConnectError = null;
  thumbnailRequests = [];
  spaces = [];
  nextConnect = null;
  status = idle;
  queue = [];
  download = null;
  downloadProgress = { receivedBytes: 0, totalBytes: 0 };
}

/** Puts a `vault.json` text in the account that connecting `spaceKey` reaches. */
export function seedVault(spaceKey: string, vaultJson: string) {
  vaults.set(spaceKey, [...(vaults.get(spaceKey) ?? []), vaultJson]);
}

/** What the last openCloudVault call received, the config the native side writes as vault.json. */
export function openedVault() {
  return opened;
}

/** What the last publishCloudVault call received. */
export function publishedVault() {
  return published;
}

/** Makes the next Connect Google Drive fail as an authorization error does. */
export function setNextConnectError(message: string) {
  nextConnectError = new Error(message);
}

/** Item ids loadThumbnail was asked for. */
export function requestedThumbnails() {
  return thumbnailRequests;
}

/** Ids passed to downloadItem that have not finished, for assertions. */
export function downloadingId() {
  return download?.id ?? null;
}

export function setDownloadProgress(receivedBytes: number, totalBytes: number) {
  downloadProgress = { receivedBytes, totalBytes };
}

/** Completes the running download as the native side does: the item is on the phone again. */
export function finishDownload() {
  download!.finish();
}

export function failDownload() {
  download!.fail(new Error('Drive request failed with 500'));
}

export function seedSpace(space: Partial<StorageSpace> & { label: string }) {
  spaces.push({
    key: `gdrive:${space.label}`,
    type: 'gdrive',
    freeBytes: 5 * 1024 * 1024 * 1024,
    ...space,
  });
}

/** The space the next Connect Google Drive adds; null makes it behave as a cancelled sign-in. */
export function setNextConnect(space: StorageSpace | null) {
  nextConnect = space;
}

/** Uploads every queued item, or only `count` of them, as the native job would. */
export function finishUploads(
  count = queue.length,
  outcome?: Partial<UploadStatus>,
) {
  const done = queue.splice(0, count);
  markUploaded(done, spaces[0].label);
  status = {
    ...status,
    doneItems: status.doneItems + done.length,
    running: queue.length > 0,
    ...outcome,
  };
}

export async function setCloudSession() {}

export async function clearCloudSession() {}

export async function findVaults(spaceKey: string) {
  return vaults.get(spaceKey) ?? [];
}

export async function openCloudVault(
  vaultKey: Uint8Array,
  config: VaultConfig,
) {
  opened = { vaultKey, config };
}

export async function publishCloudVault(
  vaultKey: Uint8Array,
  config: VaultConfig,
) {
  published = { vaultKey, config };
}

export async function loadThumbnail(id: string) {
  thumbnailRequests.push(id);
  return `file:///library/thumbs/${id}.jpg`;
}

export async function listSpaces() {
  return spaces.slice();
}

export async function connectGoogleDrive() {
  if (nextConnectError) throw nextConnectError;
  if (!nextConnect) return null;
  spaces = [...spaces.filter(s => s.key !== nextConnect!.key), nextConnect];
  return nextConnect;
}

export async function disconnectSpace(spaceKey: string) {
  spaces = spaces.filter(space => space.key !== spaceKey);
}

export async function startUpload() {
  if (!spaces.length)
    throw new Error('Connect a storage space before uploading.');
  queue = onPhoneIds();
  status = { ...idle, running: true, totalItems: queue.length };
}

export async function cancelUpload() {
  queue = [];
  status = { ...status, running: false, stopped: true };
}

export async function uploadStatus() {
  return { ...status };
}

export async function acknowledgeUpload() {
  if (!status.running) status = idle;
}

export function downloadItem(id: string) {
  downloadProgress = { receivedBytes: 0, totalBytes: 0 };
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      download = null;
    };
    download = {
      id,
      finish: () => {
        markDownloaded(id);
        done();
        resolve();
      },
      fail: error => {
        done();
        reject(error);
      },
    };
  });
}

export async function cancelDownload() {
  download?.fail(new Error('cancelled'));
}

export async function downloadStatus() {
  return { ...downloadProgress };
}

export async function removeFromCloud(id: string) {
  markOnPhone(id);
}

export async function deleteFromBoth(id: string) {
  dropItem(id);
}
