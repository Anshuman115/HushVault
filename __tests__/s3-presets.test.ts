import { S3_PRESET_IDS, S3_PRESETS } from '../src/providers/s3Presets';
import { connectS3, normalizeS3Setup, S3Setup } from '../src/providers/s3Setup';

const validSetup: S3Setup = {
  provider: 'amazon-s3',
  endpoint: 'https://s3.amazonaws.com',
  region: 'us-east-1',
  bucket: 'hushvault-test',
  accessKeyId: 'AKIAEXAMPLE',
  secretAccessKey: 'very-secret-key',
  forcePathStyle: true,
};

afterEach(() => {
  jest.restoreAllMocks();
});

test('defines all five S3 presets with safe defaults', () => {
  expect(S3_PRESET_IDS).toEqual([
    'amazon-s3',
    'cloudflare-r2',
    'backblaze-b2',
    'wasabi',
    'minio-custom',
  ]);
  expect(Object.keys(S3_PRESETS)).toEqual(S3_PRESET_IDS);
  expect(S3_PRESETS['amazon-s3']).toMatchObject({
    label: 'Amazon S3',
    endpoint: 'https://s3.amazonaws.com',
    region: 'us-east-1',
  });
  expect(S3_PRESETS['cloudflare-r2']).toMatchObject({
    label: 'Cloudflare R2',
    region: 'auto',
  });
  expect(S3_PRESETS['backblaze-b2'].label).toBe('Backblaze B2');
  expect(S3_PRESETS.wasabi.label).toBe('Wasabi');
  expect(S3_PRESETS['minio-custom'].label).toBe('MinIO or custom S3');
});

test('normalizes every R2 setup to the auto signing region', () => {
  expect(
    normalizeS3Setup({
      ...validSetup,
      provider: 'cloudflare-r2',
      endpoint: 'https://account.r2.cloudflarestorage.com',
      region: 'us-east-1',
    }).region,
  ).toBe('auto');
});

test('accepts the endpoint shape for each named provider', () => {
  const setups: S3Setup[] = [
    validSetup,
    {
      ...validSetup,
      provider: 'cloudflare-r2',
      endpoint: 'https://account.r2.cloudflarestorage.com',
      region: 'auto',
    },
    {
      ...validSetup,
      provider: 'backblaze-b2',
      endpoint: 'https://s3.us-west-004.backblazeb2.com',
      region: 'us-west-004',
    },
    {
      ...validSetup,
      provider: 'wasabi',
      endpoint: 'https://s3.us-east-1.wasabisys.com',
      region: 'us-east-1',
    },
    {
      ...validSetup,
      provider: 'minio-custom',
      endpoint: 'https://minio.example.test:9000',
      region: 'us-east-1',
    },
  ];

  for (const setup of setups) expect(normalizeS3Setup(setup)).toEqual(setup);
});

test.each([
  ['plain HTTP', { endpoint: 'http://s3.amazonaws.com' }],
  ['embedded credentials', { endpoint: 'https://user:pass@s3.amazonaws.com' }],
  ['a URL hash', { endpoint: 'https://s3.amazonaws.com/#bucket' }],
  [
    'an R2 endpoint for another provider',
    {
      provider: 'cloudflare-r2',
      endpoint: 'https://s3.amazonaws.com',
    },
  ],
] as const)('rejects %s', (_name, overrides) => {
  expect(() =>
    normalizeS3Setup({
      ...validSetup,
      ...overrides,
    } as S3Setup),
  ).toThrow('configuration');
});

test('rejects a regional endpoint that does not match its provider region', () => {
  expect(() =>
    normalizeS3Setup({
      ...validSetup,
      provider: 'backblaze-b2',
      endpoint: 'https://s3.us-west-004.backblazeb2.com',
      region: 'us-east-001',
    }),
  ).toThrow('configuration');
});

test.each(['bucket', 'accessKeyId', 'secretAccessKey'] as const)(
  'rejects a setup with no %s',
  field => {
    expect(() =>
      normalizeS3Setup({
        ...validSetup,
        [field]: '',
      }),
    ).toThrow('configuration');
  },
);

test('returns a typed connection after a successful signed bucket probe', async () => {
  const fetchSpy = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue({ ok: true, status: 200 } as Response);

  const result = await connectS3(validSetup, new AbortController().signal);

  expect(result.kind).toBe('connected');
  if (result.kind !== 'connected') return;
  expect(result.connection).toMatchObject({
    version: 2,
    provider: 'amazon-s3',
    accountLabel: 'Amazon S3',
    destinationId: 'https://s3.amazonaws.com/hushvault-test',
  });
  expect(JSON.stringify(result)).not.toContain(validSetup.secretAccessKey);
  expect(JSON.stringify(result)).not.toContain(validSetup.accessKeyId);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  const request = fetchSpy.mock.calls[0][1] as RequestInit;
  expect(request.signal).toBeInstanceOf(AbortSignal);
  expect(request.headers).toEqual(
    expect.objectContaining({
      host: 's3.amazonaws.com',
      'x-amz-content-sha256': expect.any(String),
      'x-amz-date': expect.any(String),
      Authorization: expect.stringContaining('AWS4-HMAC-SHA256'),
    }),
  );
});

test('sends an optional session token without returning it in the connection', async () => {
  const sessionToken = 'temporary-session-token';
  const fetchSpy = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue({ ok: true, status: 200 } as Response);

  const result = await connectS3(
    { ...validSetup, sessionToken },
    new AbortController().signal,
  );

  expect((fetchSpy.mock.calls[0][1] as RequestInit).headers).toEqual(
    expect.objectContaining({ 'x-amz-security-token': sessionToken }),
  );
  expect(JSON.stringify(result)).not.toContain(sessionToken);
});

test('maps an aborted S3 connection to the safe cancelled result', async () => {
  const controller = new AbortController();
  controller.abort();
  const fetchSpy = jest.spyOn(global, 'fetch');

  await expect(connectS3(validSetup, controller.signal)).resolves.toEqual({
    kind: 'cancelled',
  });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test('does not leak provider errors or credentials', async () => {
  const secret = validSetup.secretAccessKey;
  jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error(`network response contained ${secret}`));

  await expect(
    connectS3(validSetup, new AbortController().signal),
  ).rejects.toThrow('S3 connection failed');
  await expect(
    connectS3(validSetup, new AbortController().signal),
  ).rejects.not.toThrow(secret);
});
