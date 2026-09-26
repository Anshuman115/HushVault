import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha2';
import { textToBytes } from '../crypto/encoding';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function hmacBytes(key: Uint8Array, message: string): Uint8Array {
  return hmac(sha256, key, textToBytes(message));
}

export type SigV4Request = {
  method: string;
  host: string;
  path: string;
  query?: string;
  headers: Record<string, string>;
  payloadHash: string;
  amzDate: string;
};

export type SigV4Credentials = {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
};

/**
 * AWS Signature Version 4, implemented directly against the published spec
 * (no AWS SDK dependency) so it runs unmodified on React Native and web.
 * https://docs.aws.amazon.com/general/latest/gr/sigv4-signing-in-detail.html
 */
export function signAwsRequestV4(
  request: SigV4Request,
  credentials: SigV4Credentials,
): { authorization: string; signedHeaders: string } {
  const dateStamp = request.amzDate.slice(0, 8);
  const sortedHeaderNames = Object.keys(request.headers)
    .map(name => name.toLowerCase())
    .sort();
  const canonicalHeaders = sortedHeaderNames
    .map(name => `${name}:${request.headers[name].trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderNames.join(';');

  const canonicalRequest = [
    request.method,
    request.path,
    request.query ?? '',
    canonicalHeaders,
    signedHeaders,
    request.payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${credentials.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    request.amzDate,
    scope,
    hex(sha256(textToBytes(canonicalRequest))),
  ].join('\n');

  const kDate = hmacBytes(
    textToBytes(`AWS4${credentials.secretAccessKey}`),
    dateStamp,
  );
  const kRegion = hmacBytes(kDate, credentials.region);
  const kService = hmacBytes(kRegion, 's3');
  const kSigning = hmacBytes(kService, 'aws4_request');
  const signature = hex(hmacBytes(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { authorization, signedHeaders };
}

export function sha256Hex(bytes: Uint8Array): string {
  return hex(sha256(bytes));
}
