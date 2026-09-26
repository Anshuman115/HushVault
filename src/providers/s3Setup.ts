import { sha256Hex, signAwsRequestV4 } from '../storage/awsSigV4';
import type { S3PresetId } from '../domain/providerConfig';
import type { Connection, ConnectResult } from './contracts';
import { S3_PRESET_IDS, S3_PRESETS } from './s3Presets';

export type S3Setup = {
  provider: S3PresetId;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  forcePathStyle: boolean;
};

function configurationError(): never {
  throw new Error('configuration');
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function providerEndpointMatches(
  provider: S3PresetId,
  endpoint: URL,
  region: string,
): boolean {
  const host = endpoint.hostname.toLowerCase();

  if (provider === 'minio-custom') return true;

  if (provider === 'amazon-s3') {
    if (host === 's3.amazonaws.com') return true;
    const regional = host.match(
      /^s3\.(?:dualstack\.)?([a-z0-9-]+)\.amazonaws\.com$/,
    );
    return regional !== null && regional[1] === region;
  }

  if (provider === 'cloudflare-r2')
    return /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.r2\.cloudflarestorage\.com$/.test(
      host,
    );

  if (provider === 'backblaze-b2') {
    const regional = host.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/);
    return regional !== null && regional[1] === region;
  }

  const wasabiRegional = host.match(/^s3\.([a-z0-9-]+)\.wasabisys\.com$/);
  return wasabiRegional !== null && wasabiRegional[1] === region;
}

function validatedEndpoint(input: S3Setup): URL {
  if (!input || typeof input !== 'object') configurationError();

  let endpoint: URL;
  try {
    endpoint = new URL(input.endpoint);
  } catch {
    configurationError();
  }

  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username.length > 0 ||
    endpoint.password.length > 0 ||
    endpoint.hash.length > 0 ||
    !providerEndpointMatches(input.provider, endpoint, input.region)
  )
    configurationError();

  return endpoint;
}

export function normalizeS3Setup(input: S3Setup): S3Setup {
  if (
    !input ||
    typeof input !== 'object' ||
    !S3_PRESET_IDS.includes(input.provider) ||
    typeof input.forcePathStyle !== 'boolean' ||
    !hasText(input.endpoint) ||
    !hasText(input.bucket) ||
    !hasText(input.accessKeyId) ||
    !hasText(input.secretAccessKey) ||
    (input.sessionToken !== undefined && typeof input.sessionToken !== 'string')
  )
    configurationError();

  const region = input.provider === 'cloudflare-r2' ? 'auto' : input.region;
  if (!hasText(region)) configurationError();

  const endpoint = validatedEndpoint({ ...input, region });
  if (endpoint.search.length > 0) configurationError();

  return { ...input, region };
}

function endpointPath(endpoint: URL): string {
  const path = endpoint.pathname.replace(/\/+$/, '');
  return path;
}

function bucketPath(endpoint: URL, bucket: string): string {
  return `${endpointPath(endpoint)}/${encodeURIComponent(bucket)}/`;
}

function destinationId(endpoint: URL, bucket: string): string {
  return `${endpoint.origin}${endpointPath(endpoint)}/${encodeURIComponent(
    bucket,
  )}`;
}

function connectionForSetup(setup: S3Setup, endpoint: URL): Connection {
  const destination = destinationId(endpoint, setup.bucket);
  const identity = `${setup.provider}:${destination}`;
  const safeId = encodeURIComponent(identity);
  return {
    version: 2,
    id: `s3-${safeId}`,
    provider: setup.provider,
    accountId: identity,
    accountLabel: S3_PRESETS[setup.provider].label,
    credentialRef: `s3-${safeId}`,
    destinationId: destination,
  };
}

class S3ProbeError extends Error {
  constructor(readonly status: number) {
    super('S3 probe failed');
    this.name = 'S3ProbeError';
  }
}

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'name' in error &&
      (error as { name?: unknown }).name === 'AbortError',
  );
}

async function probeS3(setup: S3Setup, endpoint: URL, signal: AbortSignal) {
  const path = bucketPath(endpoint, setup.bucket);
  const query = 'list-type=2&max-keys=1';
  const host = endpoint.host;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const payloadHash = sha256Hex(new Uint8Array());
  const headers: Record<string, string> = {
    host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  };
  if (setup.sessionToken) headers['x-amz-security-token'] = setup.sessionToken;

  const { authorization } = signAwsRequestV4(
    {
      method: 'GET',
      host,
      path,
      query,
      headers,
      payloadHash,
      amzDate,
    },
    setup,
  );

  const response = await fetch(`${endpoint.origin}${path}?${query}`, {
    method: 'GET',
    headers: { ...headers, Authorization: authorization },
    signal,
  });
  if (!response.ok) throw new S3ProbeError(response.status);
}

export async function connectS3(
  input: S3Setup,
  signal: AbortSignal = new AbortController().signal,
): Promise<ConnectResult> {
  if (signal.aborted) return { kind: 'cancelled' };

  const setup = normalizeS3Setup(input);
  const endpoint = new URL(setup.endpoint);

  try {
    await probeS3(setup, endpoint, signal);
    return {
      kind: 'connected',
      connection: connectionForSetup(setup, endpoint),
    };
  } catch (error) {
    if (signal.aborted || isAbortError(error)) return { kind: 'cancelled' };
    if (error instanceof S3ProbeError) {
      if (error.status === 401 || error.status === 403)
        throw new Error('S3 connection rejected');
      throw new Error('S3 connection failed');
    }
    throw new Error('S3 connection failed');
  }
}
