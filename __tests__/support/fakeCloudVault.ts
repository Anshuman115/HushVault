import { act } from '@testing-library/react-native';
import type { VaultConfig } from '../../src/crypto/vault';
import type {
  DownloadStatus,
  R2Values,
  S3Values,
  StorageSpace,
  UploadStatus,
} from '../../src/platform/cloudVault';
import {
  markDownloaded,
  markUploaded,
  onPhoneAmong,
  removeItems,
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
  runIds: [],
  sentIds: [],
  currentIds: [],
  itemProgress: {},
  noRoom: [],
  stopped: false,
  error: null,
};

let spaces: StorageSpace[] = [];
let nextConnect: StorageSpace | null = null;
let nextConnectError: Error | null = null;
let r2Connection: R2Values | null = null;
let s3Connection: S3Values | null = null;
let status: UploadStatus = idle;
let queue: string[] = [];
let uploadTarget: string | null = null;
let download: {
  id: string;
  finish: () => void;
  fail: (error: Error) => void;
} | null = null;
let downloadProgress: DownloadStatus = { receivedBytes: 0, totalBytes: 0 };
let vaults = new Map<string, string[]>();
let opened: { vaultKey: Uint8Array; config: VaultConfig } | null = null;
let published: { vaultKey: Uint8Array; config: VaultConfig } | null = null;
let passwordChange: { vaultKey: Uint8Array; config: VaultConfig } | null = null;
let thumbnailRequests: string[] = [];
let thumbnailCancels: string[] = [];
let thumbnailCache = new Map<string, string>();
let catalogPublishCount = 0;
let removalFailures = new Map<string, string>();
let removalGate: Promise<void> | null = null;

export function resetCloud() {
  removalFailures = new Map();
  removalGate = null;
  vaults = new Map();
  opened = null;
  published = null;
  passwordChange = null;
  nextConnectError = null;
  r2Connection = null;
  s3Connection = null;
  thumbnailRequests = [];
  thumbnailCancels = [];
  thumbnailCache = new Map();
  catalogPublishCount = 0;
  spaces = [];
  nextConnect = null;
  status = idle;
  queue = [];
  uploadTarget = null;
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

/** What the last changeCloudVaultPassword call received. */
export function changedPassword() {
  return passwordChange;
}

/** What the last connectR2 call received. */
export function connectedR2() {
  return r2Connection;
}

/** What the last connectS3 call received. */
export function connectedS3() {
  return s3Connection;
}

/** Makes the next Connect Google Drive, Connect R2 or Connect S3 fail as an authorization error does. */
export function setNextConnectError(message: string) {
  nextConnectError = new Error(message);
}

/** Item ids loadThumbnail was asked for. */
export function requestedThumbnails() {
  return thumbnailRequests;
}

/** How many catalog publishes publishCatalog ran. */
export function catalogPublishes() {
  return catalogPublishCount;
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
    freeBytes: 5 * 1_000_000_000,
    ...space,
  });
}

/** The space the next Connect Google Drive adds; null makes it behave as a cancelled sign-in. */
export function setNextConnect(space: StorageSpace | null) {
  nextConnect = space;
}

/** Makes Remove from cloud and Delete from both fail for this item with `reason`, as a remote delete error does. */
export function failRemoval(id: string, reason: string) {
  removalFailures.set(id, reason);
}

/** Keeps Remove from cloud and Delete from both pending until the returned function is called. */
export function holdRemovals() {
  let release!: () => void;
  removalGate = new Promise<void>(resolve => {
    release = resolve;
  });
  return release;
}

/** Sets the items the running upload is sending now and how far each got. */
export function setItemProgress(
  itemProgress: Record<string, { sent: number; total: number }>,
) {
  status = { ...status, currentIds: Object.keys(itemProgress), itemProgress };
}

/** Marks run items as already sent while the run is still going, as the native job does. */
export function setSentIds(sentIds: string[]) {
  status = { ...status, sentIds };
}

/** Uploads every queued item, or only `count` of them, as the native job would. */
export function finishUploads(
  count = queue.length,
  outcome?: Partial<UploadStatus>,
) {
  const done = queue.splice(0, count);
  act(() => markUploaded(done, spaces[0].label));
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

export async function changeCloudVaultPassword(
  vaultKey: Uint8Array,
  config: VaultConfig,
) {
  requireNoUpload();
  passwordChange = { vaultKey, config };
}

export function cachedThumbnail(id: string) {
  return thumbnailCache.get(id) ?? null;
}

export function cancelThumbnail(id: string) {
  thumbnailCancels.push(id);
}

/** Item ids cancelThumbnail was called for. */
export function cancelledThumbnails() {
  return thumbnailCancels;
}

export async function loadThumbnail(id: string) {
  thumbnailRequests.push(id);
  const uri = `file:///library/thumbs/${id}.jpg`;
  thumbnailCache.set(id, uri);
  return uri;
}

export async function publishCatalog() {
  catalogPublishCount += 1;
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

export async function connectR2(values: R2Values) {
  requireNoUpload();
  if (nextConnectError) throw nextConnectError;
  r2Connection = values;
  const connected: StorageSpace = {
    key: `r2:${values.accountId}/${values.bucket}`,
    type: 'r2',
    label: values.bucket,
    freeBytes: values.limitBytes,
    limitBytes: values.limitBytes,
  };
  spaces = [...spaces.filter(s => s.key !== connected.key), connected];
  return connected;
}

export async function connectS3(values: S3Values) {
  requireNoUpload();
  if (nextConnectError) throw nextConnectError;
  s3Connection = values;
  const connected: StorageSpace = {
    key: `s3:${new URL(values.endpoint).host}/${values.bucket}`,
    type: 's3',
    label: values.bucket,
    freeBytes: values.limitBytes,
    limitBytes: values.limitBytes,
  };
  spaces = [...spaces.filter(s => s.key !== connected.key), connected];
  return connected;
}

/** Changes the limit and the free space with it, as the native side does. */
export async function setSpaceLimit(spaceKey: string, limitBytes: number) {
  spaces = spaces.map(space =>
    space.key === spaceKey
      ? {
          ...space,
          limitBytes,
          freeBytes:
            space.freeBytes === null
              ? null
              : space.freeBytes + limitBytes - space.limitBytes!,
        }
      : space,
  );
}

export async function disconnectSpace(spaceKey: string) {
  requireNoUpload();
  spaces = spaces.filter(space => space.key !== spaceKey);
}

/** The space key the last startUpload asked for; null is Automatic. */
export function lastUploadTarget() {
  return uploadTarget;
}

export async function startUpload(ids: string[], spaceKey: string | null) {
  if (status.running) throw new Error('An upload is already running.');
  uploadTarget = spaceKey;
  queue = onPhoneAmong(ids);
  if (!queue.length) return;
  status = {
    ...idle,
    running: true,
    totalItems: queue.length,
    runIds: queue.slice(),
  };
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
        act(() => markDownloaded(id));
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

function requireNoUpload() {
  if (status.running) throw new Error('Wait for the upload to finish.');
}

export async function removeFromCloud(ids: string[]) {
  requireNoUpload();
  await removalGate;
  return removeItems(ids, 'cloud', removalFailures);
}

export async function deleteFromBoth(ids: string[]) {
  requireNoUpload();
  await removalGate;
  return removeItems(ids, 'both', removalFailures);
}

/** Records that Cancel was pressed for the running removal or delete. */
export const cancelJob = jest.fn(async () => undefined);
