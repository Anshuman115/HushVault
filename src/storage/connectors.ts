import { StorageMetadata, StorageProvider } from './StorageProvider';
import { signAwsRequestV4, sha256Hex } from './awsSigV4';
import { dropboxPath } from '../providers/dropboxSession';

export class ConnectorNotReadyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectorNotReadyError';
  }
}

function base64Encode(raw: string): string {
  return typeof btoa === 'function'
    ? btoa(raw)
    : Buffer.from(raw, 'utf8').toString('base64');
}

const METADATA_SUFFIX = '.meta.json';

function joinUrl(base: string, ...segments: string[]): string {
  return [base.replace(/\/+$/, ''), ...segments.map(encodeURIComponent)].join(
    '/',
  );
}

// ---------------------------------------------------------------------------
// WebDAV: PUT/GET/DELETE for objects, PROPFIND (Depth: 1) for listing, and a
// companion "<id>.meta.json" object per item (plain WebDAV has no portable
// custom-property store across server implementations).
// ---------------------------------------------------------------------------

export type WebDavConfig = {
  endpoint: string;
  username: string;
  appPassword: string;
};

export class WebDavStorage implements StorageProvider {
  readonly name = 'WebDAV';
  readonly setupHint =
    'Add your HTTPS endpoint, username, and an app password. Use a server account scoped to the HushVault folder.';

  constructor(readonly config: WebDavConfig) {}

  private hasCredentials(): boolean {
    return Boolean(
      this.config.endpoint && this.config.username && this.config.appPassword,
    );
  }

  private notReady(): never {
    throw new ConnectorNotReadyError(
      `${this.name} is not connected. ${this.setupHint}`,
    );
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasCredentials() ? 'boundary-only' : 'needs-credentials';
  }

  private authHeader(): string {
    return `Basic ${base64Encode(
      `${this.config.username}:${this.config.appPassword}`,
    )}`;
  }

  private async request(
    method: string,
    name: string,
    body?: Uint8Array | string,
    extraHeaders?: Record<string, string>,
  ): Promise<Response> {
    if (!this.hasCredentials()) this.notReady();
    const response = await fetch(joinUrl(this.config.endpoint, name), {
      method,
      headers: { Authorization: this.authHeader(), ...extraHeaders },
      body: body as BodyInit | undefined,
    });
    if (response.status === 401 || response.status === 403) {
      throw new Error('WebDAV rejected the configured credentials');
    }
    return response;
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    const response = await this.request('PUT', id, bytes, {
      'Content-Type': 'application/octet-stream',
    });
    if (!response.ok)
      throw new Error(`WebDAV upload failed (${response.status})`);
    await this.setMetadata(id, metadata);
  }

  async download(id: string): Promise<Uint8Array> {
    const response = await this.request('GET', id);
    if (!response.ok)
      throw new Error(`WebDAV download failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async list(): Promise<string[]> {
    const response = await this.request(
      'PROPFIND',
      '',
      '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>',
      { Depth: '1', 'Content-Type': 'application/xml' },
    );
    if (!response.ok)
      throw new Error(`WebDAV list failed (${response.status})`);
    const body = await response.text();
    const hrefs = [...body.matchAll(/<[^:>]*:?href>([^<]+)<\/[^:>]*:?href>/gi)]
      .map(match => decodeURIComponent(match[1]))
      .map(href => href.split('/').filter(Boolean).pop() || '')
      .filter(Boolean);
    const ids = hrefs.filter(name => !name.endsWith(METADATA_SUFFIX));
    return [...new Set(ids)].sort();
  }

  async delete(id: string): Promise<void> {
    const response = await this.request('DELETE', id);
    if (!response.ok && response.status !== 404)
      throw new Error(`WebDAV delete failed (${response.status})`);
    await this.request('DELETE', `${id}${METADATA_SUFFIX}`).catch(
      () => undefined,
    );
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    const response = await this.request(
      'PUT',
      `${id}${METADATA_SUFFIX}`,
      JSON.stringify(metadata),
      { 'Content-Type': 'application/json' },
    );
    if (!response.ok)
      throw new Error(`WebDAV metadata write failed (${response.status})`);
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const response = await this.request('GET', `${id}${METADATA_SUFFIX}`);
    if (!response.ok)
      throw new Error(`WebDAV metadata read failed (${response.status})`);
    return JSON.parse(await response.text()) as StorageMetadata;
  }
}

// ---------------------------------------------------------------------------
// Google Drive: Drive REST v3 against a caller-supplied OAuth access token.
// HushVault does not perform the OAuth consent flow itself; the app screen
// asks for a token obtained through Google's own sign-in flow. Custom
// metadata rides on Drive's native `properties` field, no companion file
// needed. appDataFolder is intentionally not used (see docs/STORAGE.md).
// ---------------------------------------------------------------------------

export type GoogleDriveConfig = {
  folderId: string;
  accessToken?: string;
  /** Test-only override; production always uses the real Drive API. */
  apiBase?: string;
  /** Test-only override; production always uses the real Drive upload API. */
  uploadBase?: string;
};

type DriveFile = { id: string; name: string; properties?: StorageMetadata };

type GoogleDriveListFile = DriveFile & {
  mimeType?: string;
  trashed?: boolean;
};

type GoogleDriveListResponse = {
  files?: GoogleDriveListFile[];
  nextPageToken?: string;
};

export type GoogleDriveFolderOptions = {
  apiBase?: string;
  fetchImpl?: typeof fetch;
  persistedDestinationId?: string;
};

async function listGoogleDriveFiles(
  accessToken: string,
  apiBase: string,
  query: string,
  fields: string,
  fetchImpl: typeof fetch,
): Promise<GoogleDriveListFile[]> {
  const files: GoogleDriveListFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: query,
      fields: 'nextPageToken,files(' + fields + ')',
      spaces: 'drive',
      pageSize: '1000',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await fetchImpl(apiBase + '/files?' + params.toString(), {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    if (response.status === 401 || response.status === 403)
      throw new Error('Google Drive rejected the configured access token');
    if (!response.ok)
      throw new Error('Google Drive list failed (' + response.status + ')');
    const body = (await response.json()) as GoogleDriveListResponse;
    if (Array.isArray(body.files)) files.push(...body.files);
    pageToken = body.nextPageToken;
  } while (pageToken);
  return files;
}

async function readGoogleDriveFileById(
  accessToken: string,
  apiBase: string,
  id: string,
  fetchImpl: typeof fetch,
): Promise<GoogleDriveListFile | null> {
  const response = await fetchImpl(
    apiBase +
      '/files/' +
      encodeURIComponent(id) +
      '?fields=id,name,mimeType,trashed',
    { headers: { Authorization: 'Bearer ' + accessToken } },
  );
  if (response.status === 404) return null;
  if (response.status === 401 || response.status === 403)
    throw new Error('Google Drive rejected the configured access token');
  if (!response.ok)
    throw new Error(
      'Google Drive folder lookup failed (' + response.status + ')',
    );
  return (await response.json()) as GoogleDriveListFile;
}

export async function resolveGoogleDriveFolder(
  accessToken: string,
  options: GoogleDriveFolderOptions = {},
): Promise<string> {
  const apiBase = options.apiBase ?? 'https://www.googleapis.com/drive/v3';
  const fetchImpl = options.fetchImpl ?? fetch;
  if (options.persistedDestinationId) {
    const persisted = await readGoogleDriveFileById(
      accessToken,
      apiBase,
      options.persistedDestinationId,
      fetchImpl,
    );
    if (
      persisted?.id === options.persistedDestinationId &&
      persisted.mimeType === 'application/vnd.google-apps.folder' &&
      persisted.trashed !== true
    )
      return persisted.id;
    throw new Error('Google Drive backup folder is no longer available');
  }
  const candidates = (
    await listGoogleDriveFiles(
      accessToken,
      apiBase,
      "name = 'HushVault' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      'id,name,mimeType,trashed',
      fetchImpl,
    )
  )
    .filter(
      file =>
        file.mimeType === 'application/vnd.google-apps.folder' &&
        file.name === 'HushVault' &&
        file.trashed !== true,
    )
    .sort((left, right) => left.id.localeCompare(right.id));

  if (candidates[0]) return candidates[0].id;

  const response = await fetchImpl(apiBase + '/files', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'HushVault',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!response.ok)
    throw new Error(
      'Google Drive folder creation failed (' + response.status + ')',
    );
  const created = (await response.json()) as { id?: unknown };
  if (typeof created.id !== 'string' || !created.id)
    throw new Error('Google Drive did not return a backup folder');
  return created.id;
}

export class GoogleDriveStorage implements StorageProvider {
  readonly name = 'Google Drive';
  readonly setupHint =
    'Add an OAuth access token and choose a normal encrypted folder. appDataFolder is not used because uninstalling the app can remove it.';

  private readonly apiBase: string;
  private readonly uploadBase: string;

  constructor(readonly config: GoogleDriveConfig) {
    this.apiBase = config.apiBase ?? 'https://www.googleapis.com/drive/v3';
    this.uploadBase =
      config.uploadBase ?? 'https://www.googleapis.com/upload/drive/v3';
  }

  private hasCredentials(): boolean {
    return Boolean(this.config.folderId && this.config.accessToken);
  }

  private notReady(): never {
    throw new ConnectorNotReadyError(
      `${this.name} is not connected. ${this.setupHint}`,
    );
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasCredentials() ? 'boundary-only' : 'needs-credentials';
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    if (!this.hasCredentials()) this.notReady();
    return { Authorization: `Bearer ${this.config.accessToken}`, ...extra };
  }

  private async findFile(id: string): Promise<DriveFile | null> {
    const files = await listGoogleDriveFiles(
      this.config.accessToken!,
      this.apiBase,
      "name = '" +
        id +
        "' and '" +
        this.config.folderId +
        "' in parents and trashed = false",
      'id,name,properties',
      fetch,
    );
    return (
      files.sort((left, right) => left.id.localeCompare(right.id))[0] ?? null
    );
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    if (!this.hasCredentials()) this.notReady();
    const existing = await this.findFile(id);
    const boundary = 'hushvault-drive-boundary';
    const metadataPart = existing
      ? { properties: metadata }
      : { name: id, parents: [this.config.folderId], properties: metadata };
    const body =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${JSON.stringify(metadataPart)}\r\n` +
      `--${boundary}\r\n` +
      'Content-Type: application/octet-stream\r\n\r\n';
    const bodyBytes = concatUtf8AndBytes(body, bytes, `\r\n--${boundary}--`);

    const url = existing
      ? `${this.uploadBase}/files/${existing.id}?uploadType=multipart`
      : `${this.uploadBase}/files?uploadType=multipart`;
    const response = await fetch(url, {
      method: existing ? 'PATCH' : 'POST',
      headers: this.authHeaders({
        'Content-Type': `multipart/related; boundary=${boundary}`,
      }),
      body: bodyBytes as BodyInit,
    });
    if (!response.ok)
      throw new Error(`Google Drive upload failed (${response.status})`);
  }

  async download(id: string): Promise<Uint8Array> {
    const file = await this.findFile(id);
    if (!file) throw new Error('Google Drive object was not found');
    const response = await fetch(`${this.apiBase}/files/${file.id}?alt=media`, {
      headers: this.authHeaders(),
    });
    if (!response.ok)
      throw new Error(`Google Drive download failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async list(): Promise<string[]> {
    if (!this.hasCredentials()) this.notReady();
    const files = await listGoogleDriveFiles(
      this.config.accessToken!,
      this.apiBase,
      "'" + this.config.folderId + "' in parents and trashed = false",
      'id,name',
      fetch,
    );
    return files.map(file => file.name).sort();
  }

  async delete(id: string): Promise<void> {
    const file = await this.findFile(id);
    if (!file) return;
    const response = await fetch(`${this.apiBase}/files/${file.id}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    if (!response.ok && response.status !== 404)
      throw new Error(`Google Drive delete failed (${response.status})`);
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    const file = await this.findFile(id);
    if (!file) throw new Error('Google Drive object was not found');
    const response = await fetch(`${this.apiBase}/files/${file.id}`, {
      method: 'PATCH',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ properties: metadata }),
    });
    if (!response.ok)
      throw new Error(
        `Google Drive metadata write failed (${response.status})`,
      );
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const file = await this.findFile(id);
    if (!file) throw new Error('Google Drive object was not found');
    return file.properties ?? {};
  }
}

function concatUtf8AndBytes(
  prefix: string,
  middle: Uint8Array,
  suffix: string,
): Uint8Array {
  const prefixBytes = new TextEncoder().encode(prefix);
  const suffixBytes = new TextEncoder().encode(suffix);
  const output = new Uint8Array(
    prefixBytes.length + middle.length + suffixBytes.length,
  );
  output.set(prefixBytes, 0);
  output.set(middle, prefixBytes.length);
  output.set(suffixBytes, prefixBytes.length + middle.length);
  return output;
}

// ---------------------------------------------------------------------------
// S3-compatible storage: real AWS Signature Version 4 requests, path-style
// addressing so it also works against non-AWS S3-compatible endpoints
// (MinIO, Backblaze B2 S3 API, etc). Metadata rides on a companion
// "<id>.meta.json" object, same approach as WebDAV, for portability across
// providers whose custom-header metadata limits differ.
// ---------------------------------------------------------------------------

export type S3Config = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export class S3Storage implements StorageProvider {
  readonly name = 'S3 compatible storage';
  readonly setupHint =
    'Add an endpoint, bucket, region, and narrowly scoped credentials.';

  constructor(readonly config: S3Config) {}

  private hasCredentials(): boolean {
    return Boolean(
      this.config.endpoint &&
        this.config.bucket &&
        this.config.region &&
        this.config.accessKeyId &&
        this.config.secretAccessKey,
    );
  }

  private notReady(): never {
    throw new ConnectorNotReadyError(
      `${this.name} is not connected. ${this.setupHint}`,
    );
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasCredentials() ? 'boundary-only' : 'needs-credentials';
  }

  private host(): string {
    return this.config.endpoint.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }

  private scheme(): 'http' | 'https' {
    return this.config.endpoint.startsWith('http://') ? 'http' : 'https';
  }

  private async request(
    method: string,
    key: string,
    body?: Uint8Array,
    query?: string,
  ): Promise<Response> {
    if (!this.hasCredentials()) this.notReady();
    const host = this.host();
    const path = `/${encodeURIComponent(this.config.bucket)}/${key
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`.replace(/\/$/, key ? '' : '/');
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const payloadHash = sha256Hex(body ?? new Uint8Array());
    const headers: Record<string, string> = {
      host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
    };
    const { authorization } = signAwsRequestV4(
      { method, host, path, query, headers, payloadHash, amzDate },
      this.config,
    );
    const response = await fetch(
      `${this.scheme()}://${host}${path}${query ? `?${query}` : ''}`,
      {
        method,
        headers: { ...headers, Authorization: authorization },
        body: body as BodyInit | undefined,
      },
    );
    if (response.status === 401 || response.status === 403) {
      throw new Error('S3 rejected the configured credentials');
    }
    return response;
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    const response = await this.request('PUT', id, bytes);
    if (!response.ok) throw new Error(`S3 upload failed (${response.status})`);
    await this.setMetadata(id, metadata);
  }

  async download(id: string): Promise<Uint8Array> {
    const response = await this.request('GET', id);
    if (!response.ok)
      throw new Error(`S3 download failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async list(): Promise<string[]> {
    const response = await this.request('GET', '', undefined, 'list-type=2');
    if (!response.ok) throw new Error(`S3 list failed (${response.status})`);
    const body = await response.text();
    const keys = [...body.matchAll(/<Key>([^<]+)<\/Key>/g)].map(
      match => match[1],
    );
    return [
      ...new Set(keys.filter(key => !key.endsWith(METADATA_SUFFIX))),
    ].sort();
  }

  async delete(id: string): Promise<void> {
    const response = await this.request('DELETE', id);
    if (!response.ok && response.status !== 404)
      throw new Error(`S3 delete failed (${response.status})`);
    await this.request('DELETE', `${id}${METADATA_SUFFIX}`).catch(
      () => undefined,
    );
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    const response = await this.request(
      'PUT',
      `${id}${METADATA_SUFFIX}`,
      new TextEncoder().encode(JSON.stringify(metadata)),
    );
    if (!response.ok)
      throw new Error(`S3 metadata write failed (${response.status})`);
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const response = await this.request('GET', `${id}${METADATA_SUFFIX}`);
    if (!response.ok)
      throw new Error(`S3 metadata read failed (${response.status})`);
    return JSON.parse(await response.text()) as StorageMetadata;
  }
}

// ---------------------------------------------------------------------------
// Dropbox: API v2 against a caller-supplied long-lived or refreshed access
// token. Metadata rides on a companion "<id>.meta.json" object because
// Dropbox custom file properties require a pre-registered template in the
// App Console, which this project cannot provision on a user's behalf.
// ---------------------------------------------------------------------------

export type DropboxConfig = {
  accessToken: string;
  rootPath?: string;
  /** Test-only override; production always uses the real Dropbox RPC API. */
  apiBase?: string;
  /** Test-only override; production always uses the real Dropbox content API. */
  contentBase?: string;
};

export class DropboxStorage implements StorageProvider {
  readonly name = 'Dropbox';
  readonly setupHint =
    'Add a Dropbox access token scoped to its own app folder.';

  private readonly apiBase: string;
  private readonly contentBase: string;

  constructor(readonly config: DropboxConfig) {
    this.apiBase = config.apiBase ?? 'https://api.dropboxapi.com/2';
    this.contentBase = config.contentBase ?? 'https://content.dropboxapi.com/2';
  }

  private hasCredentials(): boolean {
    return Boolean(this.config.accessToken);
  }

  private notReady(): never {
    throw new ConnectorNotReadyError(
      `${this.name} is not connected. ${this.setupHint}`,
    );
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasCredentials() ? 'boundary-only' : 'needs-credentials';
  }

  private authHeader(): string {
    return `Bearer ${this.config.accessToken}`;
  }

  private remotePath(name: string): string {
    const root = (this.config.rootPath ?? '').replace(/^\/+|\/+$/g, '');
    const safeName = dropboxPath(name);
    return `/${[root, safeName.replace(/^\/+/, '')].filter(Boolean).join('/')}`;
  }

  private async rpc(endpoint: string, args: unknown): Promise<Response> {
    if (!this.hasCredentials()) this.notReady();
    const response = await fetch(`${this.apiBase}/${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (response.status === 401) {
      throw new Error('Dropbox rejected the configured access token');
    }
    return response;
  }

  private async contentUpload(
    path: string,
    bytes: Uint8Array,
  ): Promise<Response> {
    if (!this.hasCredentials()) this.notReady();
    const response = await fetch(`${this.contentBase}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({ path, mode: 'overwrite' }),
      },
      body: bytes as BodyInit,
    });
    if (response.status === 401) {
      throw new Error('Dropbox rejected the configured access token');
    }
    return response;
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    const response = await this.contentUpload(this.remotePath(id), bytes);
    if (!response.ok)
      throw new Error(`Dropbox upload failed (${response.status})`);
    await this.setMetadata(id, metadata);
  }

  async download(id: string): Promise<Uint8Array> {
    if (!this.hasCredentials()) this.notReady();
    const response = await fetch(`${this.contentBase}/files/download`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Dropbox-API-Arg': JSON.stringify({ path: this.remotePath(id) }),
      },
    });
    if (!response.ok)
      throw new Error(`Dropbox download failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async list(): Promise<string[]> {
    const root = (this.config.rootPath ?? '').replace(/^\/+|\/+$/g, '');
    const prefix = root ? `${root}/` : '';
    const names: string[] = [];
    let response = await this.rpc('files/list_folder', {
      path: root ? `/${root}` : '',
    });
    while (true) {
      if (!response.ok)
        throw new Error(`Dropbox list failed (${response.status})`);
      const body = (await response.json()) as {
        entries: { name: string; '.tag': string }[];
        has_more?: boolean;
        cursor?: string;
      };
      names.push(
        ...body.entries
          .filter(entry => entry['.tag'] === 'file')
          .map(entry => entry.name)
          .map(name =>
            name.startsWith(prefix) ? name.slice(prefix.length) : name,
          )
          .filter(name => !name.endsWith(METADATA_SUFFIX)),
      );
      if (!body.has_more || !body.cursor) break;
      response = await this.rpc('files/list_folder/continue', {
        cursor: body.cursor,
      });
    }
    return names.sort();
  }

  async delete(id: string): Promise<void> {
    const response = await this.rpc('files/delete_v2', {
      path: this.remotePath(id),
    });
    if (!response.ok && response.status !== 409)
      throw new Error(`Dropbox delete failed (${response.status})`);
    await this.rpc('files/delete_v2', {
      path: this.remotePath(`${id}${METADATA_SUFFIX}`),
    }).catch(() => undefined);
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    const response = await this.contentUpload(
      this.remotePath(`${id}${METADATA_SUFFIX}`),
      new TextEncoder().encode(JSON.stringify(metadata)),
    );
    if (!response.ok)
      throw new Error(`Dropbox metadata write failed (${response.status})`);
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const response = await fetch(`${this.contentBase}/files/download`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Dropbox-API-Arg': JSON.stringify({
          path: this.remotePath(`${id}${METADATA_SUFFIX}`),
        }),
      },
    });
    if (!response.ok)
      throw new Error(`Dropbox metadata read failed (${response.status})`);
    return JSON.parse(await response.text()) as StorageMetadata;
  }
}

// ---------------------------------------------------------------------------
// OneDrive: Microsoft Graph app-folder paths with metadata companion files.
// ---------------------------------------------------------------------------

export type OneDriveConfig = {
  accessToken: string;
  rootPath: string;
  apiBase?: string;
};

type OneDriveItem = { id: string; name: string };

export class OneDriveStorage implements StorageProvider {
  readonly name = 'OneDrive';
  readonly setupHint =
    'Connect a Microsoft account with access to the HushVault app folder.';

  private readonly apiBase: string;

  constructor(readonly config: OneDriveConfig) {
    this.apiBase = config.apiBase ?? 'https://graph.microsoft.com/v1.0';
  }

  private hasCredentials(): boolean {
    return Boolean(this.config.accessToken && this.config.rootPath);
  }

  private notReady(): never {
    throw new ConnectorNotReadyError(
      `${this.name} is not connected. ${this.setupHint}`,
    );
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    if (!this.hasCredentials()) this.notReady();
    return { Authorization: `Bearer ${this.config.accessToken}`, ...extra };
  }

  private pathUrl(name: string, suffix: string): string {
    const segments = `${this.config.rootPath}/${name}`
      .split('/')
      .filter(Boolean)
      .map(encodeURIComponent)
      .join('/');
    return `${this.apiBase}/me/drive/root:/${segments}:/${suffix}`;
  }

  private async listItems(): Promise<OneDriveItem[]> {
    if (!this.hasCredentials()) this.notReady();
    const response = await fetch(this.pathUrl('', 'children'), {
      headers: this.authHeaders(),
    });
    if (response.status === 401 || response.status === 403)
      throw new Error('OneDrive rejected the configured access token');
    if (!response.ok)
      throw new Error(`OneDrive list failed (${response.status})`);
    const body = (await response.json()) as { value?: OneDriveItem[] };
    return body.value ?? [];
  }

  private async findFile(name: string): Promise<OneDriveItem | null> {
    return (await this.listItems()).find(item => item.name === name) ?? null;
  }

  private async putContent(name: string, bytes: Uint8Array): Promise<void> {
    const response = await fetch(this.pathUrl(name, 'content'), {
      method: 'PUT',
      headers: this.authHeaders({ 'Content-Type': 'application/octet-stream' }),
      body: bytes as BodyInit,
    });
    if (response.status === 401 || response.status === 403)
      throw new Error('OneDrive rejected the configured access token');
    if (!response.ok)
      throw new Error(`OneDrive upload failed (${response.status})`);
  }

  private async deleteFile(name: string): Promise<void> {
    const file = await this.findFile(name);
    if (!file) return;
    const response = await fetch(
      `${this.apiBase}/me/drive/items/${encodeURIComponent(file.id)}`,
      { method: 'DELETE', headers: this.authHeaders() },
    );
    if (!response.ok && response.status !== 404)
      throw new Error(`OneDrive delete failed (${response.status})`);
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasCredentials() ? 'boundary-only' : 'needs-credentials';
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    await this.putContent(id, bytes);
    await this.setMetadata(id, metadata);
  }

  async download(id: string): Promise<Uint8Array> {
    const file = await this.findFile(id);
    if (!file) throw new Error('OneDrive object was not found');
    const response = await fetch(
      `${this.apiBase}/me/drive/items/${encodeURIComponent(file.id)}/content`,
      { headers: this.authHeaders() },
    );
    if (!response.ok)
      throw new Error(`OneDrive download failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async list(): Promise<string[]> {
    return (await this.listItems())
      .map(file => file.name)
      .filter(name => !name.endsWith(METADATA_SUFFIX))
      .sort();
  }

  async delete(id: string): Promise<void> {
    await this.deleteFile(id);
    await this.deleteFile(`${id}${METADATA_SUFFIX}`);
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    await this.putContent(
      `${id}${METADATA_SUFFIX}`,
      new TextEncoder().encode(JSON.stringify(metadata)),
    );
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const file = await this.findFile(`${id}${METADATA_SUFFIX}`);
    if (!file) throw new Error('OneDrive metadata was not found');
    const response = await fetch(
      `${this.apiBase}/me/drive/items/${encodeURIComponent(file.id)}/content`,
      { headers: this.authHeaders() },
    );
    if (!response.ok)
      throw new Error(`OneDrive metadata read failed (${response.status})`);
    return JSON.parse(await response.text()) as StorageMetadata;
  }
}

// ---------------------------------------------------------------------------
// Box: content API uploads with metadata companion files.
// ---------------------------------------------------------------------------

export type BoxConfig = {
  accessToken: string;
  folderId: string;
  apiBase?: string;
  uploadBase?: string;
};

type BoxItem = { id: string; name: string; type?: string };

export class BoxStorage implements StorageProvider {
  readonly name = 'Box';
  readonly setupHint =
    'Connect a Box account and allow HushVault to use its backup folder.';

  private readonly apiBase: string;
  private readonly uploadBase: string;

  constructor(readonly config: BoxConfig) {
    this.apiBase = config.apiBase ?? 'https://api.box.com/2.0';
    this.uploadBase = config.uploadBase ?? 'https://upload.box.com/api/2.0';
  }

  private hasCredentials(): boolean {
    return Boolean(this.config.accessToken && this.config.folderId);
  }

  private notReady(): never {
    throw new ConnectorNotReadyError(
      `${this.name} is not connected. ${this.setupHint}`,
    );
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    if (!this.hasCredentials()) this.notReady();
    return { Authorization: `Bearer ${this.config.accessToken}`, ...extra };
  }

  private async listItems(): Promise<BoxItem[]> {
    const response = await fetch(
      `${this.apiBase}/folders/${encodeURIComponent(
        this.config.folderId,
      )}/items`,
      { headers: this.authHeaders() },
    );
    if (response.status === 401 || response.status === 403)
      throw new Error('Box rejected the configured access token');
    if (!response.ok) throw new Error(`Box list failed (${response.status})`);
    const body = (await response.json()) as { entries?: BoxItem[] };
    return body.entries ?? [];
  }

  private async findFile(name: string): Promise<BoxItem | null> {
    return (await this.listItems()).find(item => item.name === name) ?? null;
  }

  private multipartBody(
    name: string,
    bytes: Uint8Array,
    includeParent: boolean,
  ): { boundary: string; body: Uint8Array } {
    const boundary = 'hushvault-box-boundary';
    const attributes = includeParent
      ? JSON.stringify({ name, parent: { id: this.config.folderId } })
      : JSON.stringify({ name });
    const prefix =
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="attributes"\r\n' +
      'Content-Type: application/json\r\n\r\n' +
      `${attributes}\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${name}"\r\n` +
      'Content-Type: application/octet-stream\r\n\r\n';
    return {
      boundary,
      body: concatUtf8AndBytes(prefix, bytes, `\r\n--${boundary}--\r\n`),
    };
  }

  private async uploadContent(name: string, bytes: Uint8Array): Promise<void> {
    const existing = await this.findFile(name);
    const endpoint = existing
      ? `${this.uploadBase}/files/${encodeURIComponent(existing.id)}/content`
      : `${this.uploadBase}/files/content`;
    const multipart = this.multipartBody(name, bytes, !existing);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: this.authHeaders({
        'Content-Type': `multipart/form-data; boundary=${multipart.boundary}`,
      }),
      body: multipart.body as BodyInit,
    });
    if (response.status === 401 || response.status === 403)
      throw new Error('Box rejected the configured access token');
    if (!response.ok) throw new Error(`Box upload failed (${response.status})`);
  }

  configurationStatus(): 'needs-credentials' | 'boundary-only' {
    return this.hasCredentials() ? 'boundary-only' : 'needs-credentials';
  }

  async upload(
    id: string,
    bytes: Uint8Array,
    metadata: StorageMetadata = {},
  ): Promise<void> {
    await this.uploadContent(id, bytes);
    await this.setMetadata(id, metadata);
  }

  async download(id: string): Promise<Uint8Array> {
    const file = await this.findFile(id);
    if (!file) throw new Error('Box object was not found');
    const response = await fetch(
      `${this.apiBase}/files/${encodeURIComponent(file.id)}/content`,
      { headers: this.authHeaders() },
    );
    if (!response.ok)
      throw new Error(`Box download failed (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async list(): Promise<string[]> {
    return (await this.listItems())
      .filter(file => file.type === undefined || file.type === 'file')
      .map(file => file.name)
      .filter(name => !name.endsWith(METADATA_SUFFIX))
      .sort();
  }

  async delete(id: string): Promise<void> {
    for (const name of [id, `${id}${METADATA_SUFFIX}`]) {
      const file = await this.findFile(name);
      if (!file) continue;
      const response = await fetch(
        `${this.apiBase}/files/${encodeURIComponent(file.id)}`,
        { method: 'DELETE', headers: this.authHeaders() },
      );
      if (!response.ok && response.status !== 404)
        throw new Error(`Box delete failed (${response.status})`);
    }
  }

  async setMetadata(id: string, metadata: StorageMetadata): Promise<void> {
    await this.uploadContent(
      `${id}${METADATA_SUFFIX}`,
      new TextEncoder().encode(JSON.stringify(metadata)),
    );
  }

  async getMetadata(id: string): Promise<StorageMetadata> {
    const file = await this.findFile(`${id}${METADATA_SUFFIX}`);
    if (!file) throw new Error('Box metadata was not found');
    const response = await fetch(
      `${this.apiBase}/files/${encodeURIComponent(file.id)}/content`,
      { headers: this.authHeaders() },
    );
    if (!response.ok)
      throw new Error(`Box metadata read failed (${response.status})`);
    return JSON.parse(await response.text()) as StorageMetadata;
  }
}
