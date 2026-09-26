export type ProviderId =
  | 'google-drive'
  | 'dropbox'
  | 'onedrive'
  | 'box'
  | 'nextcloud'
  | 'webdav'
  | 'hetzner'
  | 'amazon-s3'
  | 'cloudflare-r2'
  | 'backblaze-b2'
  | 'wasabi'
  | 'minio-custom'
  | 'folder';

export type Connection = {
  version: 2;
  id: string;
  provider: ProviderId;
  accountId: string;
  /** Provider-specific account name used to reacquire native accounts. */
  accountName?: string;
  accountLabel: string;
  credentialRef: string;
  destinationId: string;
};

export type PendingProviderRevoke = {
  provider: 'google-drive';
  accountId: string;
  accountName: string;
  /** Present for revokes created after connection identity hardening. */
  connectionId?: string;
  credentialRef?: string;
  destinationId?: string;
};

export type Access = {
  token: string;
  accountId: string;
  expiresAt?: number;
};

export type ConnectResult =
  | { kind: 'connected'; connection: Connection }
  | { kind: 'cancelled' };

export type ProviderErrorCode =
  | 'network'
  | 'cancelled'
  | 'consent-required'
  | 'configuration'
  | 'forbidden'
  | 'quota'
  | 'rate-limit'
  | 'corrupt'
  | 'unsupported'
  | 'account-mismatch';

export interface AccountSession {
  connect(signal: AbortSignal): Promise<ConnectResult>;
  acquire(connection: Connection, interactive: boolean): Promise<Access>;
  disconnect(connection: Connection): Promise<void>;
}

export type BlobSource = { uri: string; length: number };

export interface BackupStore {
  put(key: string, source: BlobSource, signal: AbortSignal): Promise<void>;
  get(key: string, targetUri: string, signal: AbortSignal): Promise<void>;
  list(
    prefix: string,
    cursor?: string,
  ): Promise<{ keys: string[]; cursor?: string }>;
  remove(key: string): Promise<void>;
}
