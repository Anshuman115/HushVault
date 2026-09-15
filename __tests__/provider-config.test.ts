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
        endpoint: 'https://storage.example/veilbox',
        username: 'me',
        appPassword: 'app-password',
      },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips a google drive config', () => {
    const config: ProviderConfig = {
      type: 'google-drive',
      googleDrive: { folderId: 'folder-1', accessToken: 'token' },
    };
    expect(parseProviderConfig(serializeProviderConfig(config))).toEqual(
      config,
    );
  });

  it('round trips an s3 config', () => {
    const config: ProviderConfig = {
      type: 's3',
      s3: {
        endpoint: 'https://s3.example.com',
        bucket: 'veilbox',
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
});
