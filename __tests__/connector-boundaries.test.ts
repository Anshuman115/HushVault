import {
  GoogleDriveStorage,
  WebDavStorage,
  S3Storage,
  DropboxStorage,
  OneDriveStorage,
  BoxStorage,
  ConnectorNotReadyError,
} from '../src/storage/connectors';

describe('cloud storage connector boundaries', () => {
  it('requires explicit credentials and never reports an unconfigured connection as ready', async () => {
    const providers = [
      new GoogleDriveStorage({ folderId: '' }),
      new WebDavStorage({ endpoint: '', username: '', appPassword: '' }),
      new S3Storage({
        endpoint: '',
        bucket: '',
        region: '',
        accessKeyId: '',
        secretAccessKey: '',
      }),
      new DropboxStorage({ accessToken: '' }),
      new OneDriveStorage({ accessToken: '', rootPath: 'HushVault' }),
      new BoxStorage({ accessToken: '', folderId: '0' }),
    ];

    for (const provider of providers) {
      await expect(provider.list()).rejects.toBeInstanceOf(
        ConnectorNotReadyError,
      );
    }
  });
});
