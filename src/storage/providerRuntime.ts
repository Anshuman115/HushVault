import {
  OAuthProviderId,
  OAuthTokens,
  refreshOAuthToken,
  tokenNeedsRefresh,
} from '../auth/oauth';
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
  saveProviderConfig,
} from '../platform/providerConfig';
import { providerLabel } from './providerRegistry';
import { StorageProvider } from './StorageProvider';
import { folderExportFileSystem } from '../platform/folderExport';

export type ResolvedStorageProvider = {
  provider: StorageProvider;
  label: string;
};

export type ProviderRuntimeOptions = {
  now?: number;
  refresh?: (
    providerId: OAuthProviderId,
    tokens: OAuthTokens,
  ) => Promise<OAuthTokens>;
  fetchImpl?: typeof fetch;
};

type OAuthEntry = {
  providerId: OAuthProviderId;
  tokens: OAuthTokens;
};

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

async function refreshIfNeeded(
  config: ProviderConfig,
  options: ProviderRuntimeOptions,
): Promise<ProviderConfig> {
  const entry = oauthEntry(config);
  if (!entry || !tokenNeedsRefresh(entry.tokens, options.now)) return config;
  try {
    const tokens = options.refresh
      ? await options.refresh(entry.providerId, entry.tokens)
      : await refreshOAuthToken(
          getOAuthClient(entry.providerId),
          entry.tokens,
          options.fetchImpl,
        );
    const updated = updateOAuthConfig(config, tokens);
    await saveProviderConfig(updated);
    return updated;
  } catch {
    await saveProviderConfig({ type: 'none' });
    throw new Error(`Reconnect ${providerLabel(entry.providerId)}`);
  }
}

export async function resolveProviderForSync(
  config: ProviderConfig,
  options: ProviderRuntimeOptions = {},
): Promise<ResolvedStorageProvider | null> {
  const current = await refreshIfNeeded(config, options);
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
