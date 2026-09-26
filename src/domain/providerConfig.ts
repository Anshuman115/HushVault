export type WebDavProviderConfig = {
  endpoint: string;
  username: string;
  appPassword: string;
};

export type OAuthStorageCredentials = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  accountLabel?: string;
};

export type GoogleDriveProviderConfig = OAuthStorageCredentials & {
  folderId: string;
  /** Missing on legacy configs, which must reconnect before use. */
  accountId?: string;
  /** Missing on legacy configs, which must reconnect before use. */
  accountName?: string;
  /** Missing on legacy configs, which must reconnect before use. */
  connectionId?: string;
};

export type S3PresetId =
  | 'amazon-s3'
  | 'cloudflare-r2'
  | 'backblaze-b2'
  | 'wasabi'
  | 'minio-custom';

export type S3ProviderConfig = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  preset?: S3PresetId;
};

export type DropboxProviderConfig = OAuthStorageCredentials & {
  rootPath?: string;
};

export type OneDriveProviderConfig = OAuthStorageCredentials & {
  rootPath: string;
  apiBase?: string;
};

export type BoxProviderConfig = OAuthStorageCredentials & {
  folderId: string;
  apiBase?: string;
  uploadBase?: string;
};

export type EncryptedFolderProviderConfig = {
  directory: string;
};

export type ProviderConfig =
  | { type: 'none' }
  | { type: 'webdav'; webdav: WebDavProviderConfig }
  | { type: 'google-drive'; googleDrive: GoogleDriveProviderConfig }
  | { type: 's3'; s3: S3ProviderConfig }
  | { type: 'dropbox'; dropbox: DropboxProviderConfig }
  | { type: 'onedrive'; onedrive: OneDriveProviderConfig }
  | { type: 'box'; box: BoxProviderConfig }
  | {
      type: 'encrypted-folder';
      encryptedFolder: EncryptedFolderProviderConfig;
    };

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readOAuthCredentials(
  value: Record<string, unknown> | undefined,
): OAuthStorageCredentials | null {
  if (!isString(value?.accessToken)) return null;
  const credentials: OAuthStorageCredentials = {
    accessToken: value.accessToken,
  };
  if (value.refreshToken !== undefined) {
    if (!isString(value.refreshToken)) return null;
    credentials.refreshToken = value.refreshToken;
  }
  if (value.expiresAt !== undefined) {
    if (!isNumber(value.expiresAt)) return null;
    credentials.expiresAt = value.expiresAt;
  }
  if (value.accountLabel !== undefined) {
    if (!isString(value.accountLabel)) return null;
    credentials.accountLabel = value.accountLabel;
  }
  return credentials;
}

const S3_PRESET_IDS: S3PresetId[] = [
  'amazon-s3',
  'cloudflare-r2',
  'backblaze-b2',
  'wasabi',
  'minio-custom',
];

export function parseProviderConfig(raw: string | null): ProviderConfig {
  if (!raw) return { type: 'none' };
  try {
    const value = JSON.parse(raw) as {
      type?: unknown;
      webdav?: Record<string, unknown>;
      googleDrive?: Record<string, unknown>;
      s3?: Record<string, unknown>;
      dropbox?: Record<string, unknown>;
      onedrive?: Record<string, unknown>;
      box?: Record<string, unknown>;
      encryptedFolder?: Record<string, unknown>;
    };

    if (
      value.type === 'webdav' &&
      isString(value.webdav?.endpoint) &&
      isString(value.webdav?.username) &&
      isString(value.webdav?.appPassword)
    ) {
      return {
        type: 'webdav',
        webdav: {
          endpoint: value.webdav!.endpoint as string,
          username: value.webdav!.username as string,
          appPassword: value.webdav!.appPassword as string,
        },
      };
    }

    const googleCredentials = readOAuthCredentials(value.googleDrive);
    if (
      value.type === 'google-drive' &&
      googleCredentials &&
      isString(value.googleDrive?.folderId)
    ) {
      return {
        type: 'google-drive',
        googleDrive: {
          folderId: value.googleDrive!.folderId as string,
          ...(isString(value.googleDrive?.accountId) &&
          value.googleDrive.accountId.length > 0
            ? { accountId: value.googleDrive.accountId }
            : {}),
          ...(isString(value.googleDrive?.accountName) &&
          value.googleDrive.accountName.length > 0
            ? { accountName: value.googleDrive.accountName }
            : {}),
          ...(isString(value.googleDrive?.connectionId) &&
          value.googleDrive.connectionId.length > 0
            ? { connectionId: value.googleDrive.connectionId }
            : {}),
          ...googleCredentials,
        },
      };
    }

    if (
      value.type === 's3' &&
      isString(value.s3?.endpoint) &&
      isString(value.s3?.bucket) &&
      isString(value.s3?.region) &&
      isString(value.s3?.accessKeyId) &&
      isString(value.s3?.secretAccessKey)
    ) {
      if (
        value.s3?.preset !== undefined &&
        (!isString(value.s3.preset) ||
          !S3_PRESET_IDS.includes(value.s3.preset as S3PresetId))
      )
        return { type: 'none' };
      return {
        type: 's3',
        s3: {
          endpoint: value.s3!.endpoint as string,
          bucket: value.s3!.bucket as string,
          region: value.s3!.region as string,
          accessKeyId: value.s3!.accessKeyId as string,
          secretAccessKey: value.s3!.secretAccessKey as string,
          ...(value.s3!.preset
            ? { preset: value.s3!.preset as S3PresetId }
            : {}),
        },
      };
    }

    const dropboxCredentials = readOAuthCredentials(value.dropbox);
    if (value.type === 'dropbox' && dropboxCredentials) {
      if (
        value.dropbox?.rootPath !== undefined &&
        !isString(value.dropbox.rootPath)
      )
        return { type: 'none' };
      return {
        type: 'dropbox',
        dropbox: {
          ...dropboxCredentials,
          ...(value.dropbox?.rootPath
            ? { rootPath: value.dropbox.rootPath }
            : {}),
        },
      };
    }

    const oneDriveCredentials = readOAuthCredentials(value.onedrive);
    if (
      value.type === 'onedrive' &&
      oneDriveCredentials &&
      isString(value.onedrive?.rootPath)
    ) {
      return {
        type: 'onedrive',
        onedrive: { rootPath: value.onedrive.rootPath, ...oneDriveCredentials },
      };
    }

    const boxCredentials = readOAuthCredentials(value.box);
    if (
      value.type === 'box' &&
      boxCredentials &&
      isString(value.box?.folderId)
    ) {
      return {
        type: 'box',
        box: { folderId: value.box.folderId, ...boxCredentials },
      };
    }

    if (
      value.type === 'encrypted-folder' &&
      isString(value.encryptedFolder?.directory)
    ) {
      return {
        type: 'encrypted-folder',
        encryptedFolder: { directory: value.encryptedFolder.directory },
      };
    }

    return { type: 'none' };
  } catch {
    return { type: 'none' };
  }
}

export function serializeProviderConfig(config: ProviderConfig): string {
  return JSON.stringify(config);
}
