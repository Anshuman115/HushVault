import {
  buildAuthorizationUrl,
  createPkceRequest,
  exchangeOAuthCode,
  OAuthProviderId,
  OAuthTokens,
  parseOAuthCallback,
  PkceRequest,
} from './oauth';
import { getOAuthClient } from './oauthClients';
import { openOAuthUrl, waitForOAuthCallback } from '../platform/oauth';
import {
  BoxProviderConfig,
  DropboxProviderConfig,
  GoogleDriveProviderConfig,
  OneDriveProviderConfig,
  ProviderConfig,
} from '../domain/providerConfig';
import { saveProviderConfig } from '../platform/providerConfig';

const BACKUP_FOLDER = 'HushVault';

export type OAuthConnectOptions = {
  getClient?: typeof getOAuthClient;
  openUrl?: typeof openOAuthUrl;
  waitForCallback?: typeof waitForOAuthCallback;
  fetchImpl?: typeof fetch;
};

async function authorizedJson(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  init: RequestInit = {},
): Promise<Record<string, unknown>> {
  const response = await fetchImpl(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok)
    throw new Error(`Provider request failed (${response.status})`);
  return (await response.json()) as Record<string, unknown>;
}

async function accountLabel(
  providerId: OAuthProviderId,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string | undefined> {
  try {
    const endpoints: Record<OAuthProviderId, string> = {
      'google-drive': 'https://www.googleapis.com/oauth2/v3/userinfo',
      dropbox: 'https://api.dropboxapi.com/2/users/get_current_account',
      onedrive: 'https://graph.microsoft.com/v1.0/me',
      box: 'https://api.box.com/2.0/users/me',
    };
    const body = providerId === 'dropbox' ? JSON.stringify({}) : undefined;
    const payload = await authorizedJson(
      endpoints[providerId],
      accessToken,
      fetchImpl,
      {
        method: providerId === 'dropbox' ? 'POST' : 'GET',
        ...(body
          ? { body, headers: { 'Content-Type': 'application/json' } }
          : {}),
      },
    );
    const candidates = [
      payload.email,
      payload.mail,
      payload.login,
      payload.name,
    ];
    return candidates.find(value => typeof value === 'string') as
      | string
      | undefined;
  } catch {
    return undefined;
  }
}

async function ensureGoogleFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const query = encodeURIComponent(
    `name = '${BACKUP_FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const search = await authorizedJson(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    accessToken,
    fetchImpl,
  );
  const existing = Array.isArray(search.files) ? search.files[0] : undefined;
  if (
    existing &&
    typeof existing === 'object' &&
    typeof existing.id === 'string'
  )
    return existing.id;
  const created = await authorizedJson(
    'https://www.googleapis.com/drive/v3/files',
    accessToken,
    fetchImpl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: BACKUP_FOLDER,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
  );
  if (typeof created.id !== 'string')
    throw new Error('Google Drive did not return a backup folder');
  return created.id;
}

async function ensureDropboxFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const response = await fetchImpl(
    'https://api.dropboxapi.com/2/files/create_folder_v2',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ path: `/${BACKUP_FOLDER}`, autorename: false }),
    },
  );
  if (!response.ok && response.status !== 409)
    throw new Error('Dropbox could not create the HushVault folder');
  return `/${BACKUP_FOLDER}`;
}

async function ensureOneDriveFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const response = await fetchImpl(
    'https://graph.microsoft.com/v1.0/me/drive/root/children',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: BACKUP_FOLDER,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'fail',
      }),
    },
  );
  if (!response.ok && response.status !== 409)
    throw new Error('OneDrive could not create the HushVault folder');
  return BACKUP_FOLDER;
}

async function ensureBoxFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const listing = await authorizedJson(
    'https://api.box.com/2.0/folders/0/items?fields=id,name,type',
    accessToken,
    fetchImpl,
  );
  const existing = Array.isArray(listing.entries)
    ? listing.entries.find(
        value =>
          value &&
          typeof value === 'object' &&
          value.name === BACKUP_FOLDER &&
          value.type === 'folder',
      )
    : undefined;
  if (
    existing &&
    typeof existing === 'object' &&
    typeof existing.id === 'string'
  )
    return existing.id;
  const created = await authorizedJson(
    'https://api.box.com/2.0/folders',
    accessToken,
    fetchImpl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: BACKUP_FOLDER, parent: { id: '0' } }),
    },
  );
  if (typeof created.id !== 'string')
    throw new Error('Box did not return a backup folder');
  return created.id;
}

function configForTokens(
  providerId: OAuthProviderId,
  tokens: OAuthTokens & { accountLabel?: string },
  folder: string,
): ProviderConfig {
  if (providerId === 'google-drive') {
    const googleDrive: GoogleDriveProviderConfig = {
      folderId: folder,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      accountLabel: tokens.accountLabel,
    };
    return { type: 'google-drive', googleDrive };
  }
  if (providerId === 'dropbox') {
    const dropbox: DropboxProviderConfig = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      accountLabel: tokens.accountLabel,
      rootPath: folder,
    };
    return { type: 'dropbox', dropbox };
  }
  if (providerId === 'onedrive') {
    const onedrive: OneDriveProviderConfig = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      accountLabel: tokens.accountLabel,
      rootPath: folder,
    };
    return { type: 'onedrive', onedrive };
  }
  const box: BoxProviderConfig = {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: tokens.expiresAt,
    accountLabel: tokens.accountLabel,
    folderId: folder,
  };
  return { type: 'box', box };
}

export async function connectOAuthProvider(
  providerId: OAuthProviderId,
  options: OAuthConnectOptions = {},
): Promise<ProviderConfig> {
  const getClient = options.getClient ?? getOAuthClient;
  const openUrl = options.openUrl ?? openOAuthUrl;
  const waitForCallback = options.waitForCallback ?? waitForOAuthCallback;
  const fetchImpl = options.fetchImpl ?? fetch;
  const client = getClient(providerId);
  const request: PkceRequest = await createPkceRequest();
  const callbackPromise = waitForCallback();
  await openUrl(buildAuthorizationUrl(client, request));
  const callback = parseOAuthCallback(await callbackPromise, request.state);
  const tokens = await exchangeOAuthCode(
    client,
    request,
    callback.code,
    fetchImpl,
  );
  const label = await accountLabel(providerId, tokens.accessToken, fetchImpl);
  const labeledTokens = { ...tokens, accountLabel: label };
  let folder: string;
  if (providerId === 'google-drive')
    folder = await ensureGoogleFolder(tokens.accessToken, fetchImpl);
  else if (providerId === 'dropbox')
    folder = await ensureDropboxFolder(tokens.accessToken, fetchImpl);
  else if (providerId === 'onedrive')
    folder = await ensureOneDriveFolder(tokens.accessToken, fetchImpl);
  else folder = await ensureBoxFolder(tokens.accessToken, fetchImpl);
  const config = configForTokens(providerId, labeledTokens, folder);
  await saveProviderConfig(config);
  return config;
}

export async function disconnectProvider(): Promise<void> {
  await saveProviderConfig({ type: 'none' });
}
