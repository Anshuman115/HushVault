import {
  OAuthProviderId,
  OAuthTokens,
  refreshOAuthToken,
  tokenNeedsRefresh,
} from '../auth/oauth';
import { Platform } from 'react-native';
import { getOAuthClient } from '../auth/oauthClients';
import {
  DropboxStorage,
  GoogleDriveStorage,
  OneDriveStorage,
  BoxStorage,
  S3Storage,
  WebDavStorage,
} from './connectors';
import { EncryptedFolderStorage } from './EncryptedFolderStorage';
import { ProviderConfig } from '../domain/providerConfig';
import {
  loadProviderConfig,
  readConnection,
  saveProviderConfigIfCurrent,
  getProviderConfigGeneration,
} from '../platform/providerConfig';
import {
  createGoogleSession,
  getNativeGoogleSession,
} from '../providers/googleSession';
import type { AccountSession, Connection } from '../providers/contracts';
import { providerLabel } from './providerRegistry';
import { StorageProvider } from './StorageProvider';
import { folderExportFileSystem } from '../platform/folderExport';

export type ResolvedStorageProvider = {
  provider: StorageProvider;
  label: string;
};

export type ProviderRuntimeOptions = {
  now?: number;
  connectionId?: string;
  refresh?: (
    providerId: OAuthProviderId,
    tokens: OAuthTokens,
  ) => Promise<OAuthTokens>;
  fetchImpl?: typeof fetch;
  googleSession?: AccountSession;
};

type OAuthEntry = {
  providerId: OAuthProviderId;
  tokens: OAuthTokens;
};

export class ProviderRefreshError extends Error {
  readonly code:
    | 'network'
    | 'rate-limit'
    | 'consent-required'
    | 'stale-connection';
  readonly retryable: boolean;

  constructor(
    provider: OAuthProviderId,
    code: 'network' | 'rate-limit' | 'consent-required' | 'stale-connection',
  ) {
    const action = code === 'consent-required' ? 'Reconnect' : 'Retry';
    super(`${action} ${providerLabel(provider)}`);
    this.name = 'ProviderRefreshError';
    this.code = code;
    this.retryable = code !== 'consent-required';
  }
}

const refreshFlights = new Map<string, Promise<ProviderConfig>>();

function oauthEntry(config: ProviderConfig): OAuthEntry | null {
  if (config.type === 'google-drive')
    return { providerId: 'google-drive', tokens: config.googleDrive };
  if (config.type === 'dropbox')
    return { providerId: 'dropbox', tokens: config.dropbox };
  if (config.type === 'onedrive')
    return { providerId: 'onedrive', tokens: config.onedrive };
  if (config.type === 'box') return { providerId: 'box', tokens: config.box };
  return null;
}

function updateOAuthConfig(
  config: ProviderConfig,
  tokens: OAuthTokens,
): ProviderConfig {
  if (config.type === 'google-drive')
    return {
      type: 'google-drive',
      googleDrive: { ...config.googleDrive, ...tokens },
    };
  if (config.type === 'dropbox')
    return { type: 'dropbox', dropbox: { ...config.dropbox, ...tokens } };
  if (config.type === 'onedrive')
    return { type: 'onedrive', onedrive: { ...config.onedrive, ...tokens } };
  if (config.type === 'box')
    return { type: 'box', box: { ...config.box, ...tokens } };
  return config;
}

function refreshKey(
  config: ProviderConfig,
  options: ProviderRuntimeOptions,
): string {
  return JSON.stringify({
    connectionId: options.connectionId ?? null,
    identity: providerConfigIdentity(config),
  });
}

function refreshErrorCode(error: unknown): ProviderRefreshError['code'] {
  const candidate = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
    oauthError?: unknown;
    oauthErrorDescription?: unknown;
    responseBody?: unknown;
  };
  const body =
    candidate.responseBody && typeof candidate.responseBody === 'object'
      ? (candidate.responseBody as {
          error?: unknown;
          error_description?: unknown;
        })
      : undefined;
  const oauthError = [candidate.oauthError, body?.error].find(
    value => typeof value === 'string',
  );
  const oauthDescription = [
    candidate.oauthErrorDescription,
    body?.error_description,
  ].find(value => typeof value === 'string');
  const explicitInvalidGrant = [
    candidate.code,
    candidate.message,
    oauthError,
    oauthDescription,
  ].some(
    value =>
      typeof value === 'string' &&
      value.trim().toLowerCase() === 'invalid_grant',
  );
  const confirmedRevocation =
    candidate.code === 'consent-required' ||
    candidate.code === 'revoked' ||
    candidate.code === 'token-revoked' ||
    oauthError === 'revoked_token' ||
    oauthError === 'token_revoked';
  if (confirmedRevocation || explicitInvalidGrant) return 'consent-required';
  if (candidate.status === 429 || candidate.code === 'rate-limit')
    return 'rate-limit';
  return 'network';
}

function providerConfigIdentity(config: ProviderConfig): string {
  const value = config as ProviderConfig & {
    connectionId?: string;
    credentialRef?: string;
  };
  if (config.type === 'google-drive')
    return JSON.stringify([
      config.type,
      config.googleDrive.folderId,
      config.googleDrive.accountId ?? '',
      config.googleDrive.accountName ?? '',
      config.googleDrive.connectionId ?? '',
      value.credentialRef ?? '',
      config.googleDrive.refreshToken ?? config.googleDrive.accessToken,
    ]);
  if (config.type === 'dropbox')
    return JSON.stringify([
      config.type,
      config.dropbox.rootPath ?? '',
      value.connectionId ?? '',
      value.credentialRef ?? '',
      config.dropbox.refreshToken ?? config.dropbox.accessToken,
    ]);
  if (config.type === 'onedrive')
    return JSON.stringify([
      config.type,
      config.onedrive.rootPath,
      value.connectionId ?? '',
      value.credentialRef ?? '',
      config.onedrive.refreshToken ?? config.onedrive.accessToken,
    ]);
  if (config.type === 'box')
    return JSON.stringify([
      config.type,
      config.box.folderId,
      value.connectionId ?? '',
      value.credentialRef ?? '',
      config.box.refreshToken ?? config.box.accessToken,
    ]);
  if (config.type === 'webdav')
    return JSON.stringify([
      config.type,
      config.webdav.endpoint,
      config.webdav.username,
    ]);
  if (config.type === 's3')
    return JSON.stringify([
      config.type,
      config.s3.endpoint,
      config.s3.bucket,
      config.s3.region,
      config.s3.accessKeyId,
    ]);
  if (config.type === 'encrypted-folder')
    return JSON.stringify([config.type, config.encryptedFolder.directory]);
  return config.type;
}

async function performRefresh(
  config: ProviderConfig,
  options: ProviderRuntimeOptions,
): Promise<ProviderConfig> {
  const entry = oauthEntry(config);
  if (!entry || !tokenNeedsRefresh(entry.tokens, options.now)) return config;
  const startGeneration = getProviderConfigGeneration?.();
  const configAtStart = await loadProviderConfig();
  const ownsPersistedConfig =
    options.connectionId !== undefined ||
    JSON.stringify(configAtStart) === JSON.stringify(config);
  let tokens: OAuthTokens;
  try {
    tokens = options.refresh
      ? await options.refresh(entry.providerId, entry.tokens)
      : await refreshOAuthToken(
          getOAuthClient(entry.providerId),
          entry.tokens,
          options.fetchImpl,
        );
  } catch (error) {
    throw new ProviderRefreshError(entry.providerId, refreshErrorCode(error));
  }
  const updated = updateOAuthConfig(config, tokens);
  if (!ownsPersistedConfig) {
    const configAtCommit = await loadProviderConfig();
    if (
      configAtCommit.type !== 'none' &&
      providerConfigIdentity(configAtCommit) !== providerConfigIdentity(config)
    )
      throw new ProviderRefreshError(entry.providerId, 'stale-connection');
    if (
      configAtCommit.type === 'none' &&
      startGeneration !== undefined &&
      getProviderConfigGeneration?.() !== startGeneration
    )
      throw new ProviderRefreshError(entry.providerId, 'network');
    return updated;
  }
  const committed = await saveProviderConfigIfCurrent(
    config,
    updated,
    startGeneration,
  );
  if (!committed) throw new ProviderRefreshError(entry.providerId, 'network');
  return updated;
}

async function refreshIfNeeded(
  config: ProviderConfig,
  options: ProviderRuntimeOptions,
): Promise<ProviderConfig> {
  const entry = oauthEntry(config);
  if (!entry || !tokenNeedsRefresh(entry.tokens, options.now)) return config;
  const key = refreshKey(config, options);
  const existing = refreshFlights.get(key);
  if (existing) return existing;
  const flight = performRefresh(config, options);
  refreshFlights.set(key, flight);
  try {
    return await flight;
  } finally {
    if (refreshFlights.get(key) === flight) refreshFlights.delete(key);
  }
}

async function reacquireGoogleForRuntime(
  config: ProviderConfig,
  options: ProviderRuntimeOptions,
): Promise<ProviderConfig> {
  if (config.type !== 'google-drive') return config;
  const connection = await validatedGoogleConnection(config);
  const session =
    options.googleSession ??
    (Platform.OS === 'android'
      ? createGoogleSession(getNativeGoogleSession())
      : undefined);
  if (!session) return config;
  const access = await session.acquire(connection, false);
  return updateOAuthConfig(config, {
    accessToken: access.token,
    ...(access.expiresAt === undefined ? {} : { expiresAt: access.expiresAt }),
  });
}

async function validatedGoogleConnection(
  config: Extract<ProviderConfig, { type: 'google-drive' }>,
): Promise<Connection> {
  const linkage = config.googleDrive;
  const connection = await readConnection();
  if (
    typeof linkage.accountId !== 'string' ||
    linkage.accountId.length === 0 ||
    typeof linkage.accountName !== 'string' ||
    linkage.accountName.length === 0 ||
    typeof linkage.connectionId !== 'string' ||
    linkage.connectionId.length === 0 ||
    !connection ||
    connection.provider !== 'google-drive'
  )
    throw new ProviderRefreshError('google-drive', 'consent-required');
  if (
    connection.accountId !== linkage.accountId ||
    connection.accountName !== linkage.accountName ||
    connection.id !== linkage.connectionId ||
    connection.destinationId !== linkage.folderId ||
    connection.destinationId === 'pending'
  )
    throw new ProviderRefreshError('google-drive', 'stale-connection');
  return connection;
}

export async function resolveProviderForSync(
  config: ProviderConfig,
  options: ProviderRuntimeOptions = {},
): Promise<ResolvedStorageProvider | null> {
  let current: ProviderConfig;
  if (config.type === 'google-drive') {
    await validatedGoogleConnection(config);
    current =
      options.googleSession !== undefined || Platform.OS === 'android'
        ? await reacquireGoogleForRuntime(config, options)
        : await refreshIfNeeded(config, options);
  } else {
    current = await refreshIfNeeded(config, options);
  }
  if (current.type === 'none') return null;
  if (current.type === 'webdav')
    return { provider: new WebDavStorage(current.webdav), label: 'WebDAV' };
  if (current.type === 'google-drive')
    return {
      provider: new GoogleDriveStorage(current.googleDrive),
      label: 'Google Drive',
    };
  if (current.type === 'dropbox')
    return { provider: new DropboxStorage(current.dropbox), label: 'Dropbox' };
  if (current.type === 'onedrive')
    return {
      provider: new OneDriveStorage(current.onedrive),
      label: 'OneDrive',
    };
  if (current.type === 'box')
    return { provider: new BoxStorage(current.box), label: 'Box' };
  if (current.type === 'encrypted-folder')
    return {
      provider: new EncryptedFolderStorage(
        current.encryptedFolder,
        folderExportFileSystem,
      ),
      label: 'Encrypted folder export',
    };
  return {
    provider: new S3Storage(current.s3),
    label: current.s3.preset
      ? providerLabel(current.s3.preset)
      : 'S3 compatible storage',
  };
}

export async function configuredProviderForSync(
  options: ProviderRuntimeOptions = {},
): Promise<ResolvedStorageProvider | null> {
  return resolveProviderForSync(await loadProviderConfig(), options);
}
