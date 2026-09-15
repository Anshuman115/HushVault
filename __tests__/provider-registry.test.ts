import {
  PROVIDER_DEFINITIONS,
  S3_PRESETS,
} from '../src/storage/providerRegistry';

test('registry exposes consumer and advanced provider choices', () => {
  const labels = PROVIDER_DEFINITIONS.map(provider => provider.label);
  expect(labels).toEqual(
    expect.arrayContaining([
      'Google Drive',
      'Dropbox',
      'OneDrive',
      'Box',
      'WebDAV',
      'Amazon S3',
      'Cloudflare R2',
      'Backblaze B2',
      'Wasabi',
      'MinIO or custom S3',
    ]),
  );
});

test('S3 presets contain endpoint and region defaults', () => {
  expect(S3_PRESETS['cloudflare-r2']).toEqual({
    label: 'Cloudflare R2',
    endpoint: '',
    region: 'auto',
  });
  expect(S3_PRESETS['amazon-s3']).toEqual({
    label: 'Amazon S3',
    endpoint: 'https://s3.amazonaws.com',
    region: 'us-east-1',
  });
});
