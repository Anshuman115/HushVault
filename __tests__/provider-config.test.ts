import {
  parseProviderConfig,
  serializeProviderConfig,
  ProviderConfig,
} from '../src/domain/providerConfig';

describe('provider config', () => {
  it('defaults to none when nothing is stored or data is corrupt', () => {
    expect(parseProviderConfig(null)).toEqual({ type: 'none' });
    expect(parseProviderConfig('not json')).toEqual({ type: 'none' });
    expect(parseProviderConfig(JSON.stringify({ type: 'webdav' }))).toEqual({
      type: 'none',
    });
  });

  it('round trips a webdav config', () => {
    const config: ProviderConfig = {
      type: 'webdav',
      webdav: {
        endpoint: 'https://storage.example/hushvault',
        username: 'me',
        appPassword: 'app-password',
      },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips a google drive config', () => {
    const config = {
      type: 'google-drive',
      googleDrive: {
        folderId: 'folder-1',
        accountId: 'stable-account-1',
        accountName: 'person@example.com',
        connectionId: 'connection-1',
        accessToken: 'token',
      },
    } as ProviderConfig;
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips an s3 config', () => {
    const config: ProviderConfig = {
      type: 's3',
      s3: {
        endpoint: 'https://s3.example.com',
        bucket: 'hushvault',
        region: 'us-east-1',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips a dropbox config', () => {
    const config: ProviderConfig = {
      type: 'dropbox',
      dropbox: { accessToken: 'token' },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips refreshable consumer credentials', () => {
    const config: ProviderConfig = {
      type: 'onedrive',
      onedrive: {
        accessToken: 'access',
        refreshToken: 'refresh',
        expiresAt: 4_000_000,
        accountLabel: 'person@example.com',
        rootPath: 'HushVault',
      },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips an S3 preset without changing its endpoint contract', () => {
    const config: ProviderConfig = {
      type: 's3',
      s3: {
        endpoint: 'https://r2.example.com',
        bucket: 'hushvault',
        region: 'auto',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        preset: 'cloudflare-r2',
      },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips an encrypted folder export config', () => {
    const config: ProviderConfig = {
      type: 'encrypted-folder',
      encryptedFolder: { directory: '/private/HushVaultExport' },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });
});
