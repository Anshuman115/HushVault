import { NativeModules, PermissionsAndroid } from 'react-native';
import { bytesToBase64 } from '../crypto/encoding';
import type { VaultConfig } from '../crypto/vault';
import { withSystemDialog } from './systemDialog';

export type StorageSpace = {
  key: string;
  type: 'gdrive';
  label: string;
  /** Null when the account could not be reached. */
  freeBytes: number | null;
};

export type UploadStatus = {
  running: boolean;
  doneItems: number;
  totalItems: number;
  sentBytes: number;
  totalBytes: number;
  /** Names of items no storage space had room for. */
  noRoom: string[];
  stopped: boolean;
  error: string | null;
};

type NativeCloudVault = {
  setSession(vaultKeyBase64: string, vaultConfigJson: string): Promise<void>;
  clearSession(): Promise<void>;
  listSpaces(): Promise<StorageSpace[]>;
  connectGoogleDrive(): Promise<StorageSpace | null>;
  disconnectSpace(spaceKey: string): Promise<void>;
  startUpload(): Promise<void>;
  cancelUpload(): Promise<void>;
  uploadStatus(): Promise<UploadStatus>;
};

const native = NativeModules.CloudVault as NativeCloudVault;

/** Gives the native side the vault key for uploads. The vault config becomes `vault.json` in the cloud. */
export function setCloudSession(vaultKey: Uint8Array, config: VaultConfig) {
  return native.setSession(bytesToBase64(vaultKey), JSON.stringify(config));
}

export function clearCloudSession() {
  return native.clearSession();
}

export function listSpaces() {
  return native.listSpaces();
}

/** Resolves the connected space, or null when the user cancelled Google sign-in. */
export function connectGoogleDrive() {
  return withSystemDialog(() => native.connectGoogleDrive());
}

export function disconnectSpace(spaceKey: string) {
  return native.disconnectSpace(spaceKey);
}

export async function startUpload() {
  await withSystemDialog(() =>
    PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    ),
  );
  return native.startUpload();
}

export function cancelUpload() {
  return native.cancelUpload();
}

export function uploadStatus() {
  return native.uploadStatus();
}
