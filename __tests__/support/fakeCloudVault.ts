import type { StorageSpace, UploadStatus } from '../../src/platform/cloudVault';
import { markUploaded, onPhoneIds } from './fakeLocalLibrary';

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
let status: UploadStatus = idle;
let queue: string[] = [];

export function resetCloud() {
  spaces = [];
  nextConnect = null;
  status = idle;
  queue = [];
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

export async function listSpaces() {
  return spaces.slice();
}

export async function connectGoogleDrive() {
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
