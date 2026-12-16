import crypto from 'node:crypto';
import { signAwsRequestV4, sha256Hex } from '../src/storage/awsSigV4';

/**
 * Independent reference implementation of SigV4 (Node's built-in crypto,
 * not @noble/hashes) to cross-check our signer against the published
 * algorithm rather than against itself.
 */
function referenceSign(
  method: string,
  host: string,
  path: string,
  query: string,
  amzDate: string,
  payloadHash: string,
  credentials: { accessKeyId: string; secretAccessKey: string; region: string },
): string {
  const dateStamp = amzDate.slice(0, 8);
  const headers: Record<string, string> = {
    host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  };
  const signedHeaders = Object.keys(headers).sort().join(';');
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map(name => `${name}:${headers[name]}\n`)
    .join('');
  const canonicalRequest = [
    method,
    path,
    query,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/${credentials.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');
  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest();
  const kDate = hmac(`AWS4${credentials.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, credentials.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');
  return (
    `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`
  );
}

describe('signAwsRequestV4', () => {
  it('matches an independent reference implementation of the published algorithm', () => {
    const credentials = {
      accessKeyId: 'AKIDEXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
    };
    const host = 'examplebucket.s3.amazonaws.com';
    const path = '/hushvault/object-1';
    const amzDate = '20260908T012233Z';
    const payloadHash = sha256Hex(new Uint8Array([1, 2, 3]));

    const { authorization } = signAwsRequestV4(
      {
        method: 'PUT',
        host,
        path,
        query: '',
        headers: {
          host,
          'x-amz-date': amzDate,
          'x-amz-content-sha256': payloadHash,
        },
        payloadHash,
        amzDate,
      },
      credentials,
    );

    expect(authorization).toBe(
      referenceSign('PUT', host, path, '', amzDate, payloadHash, credentials),
    );
  });

  it('produces a different signature for a different payload', () => {
    const credentials = {
      accessKeyId: 'AKIDEXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
    };
    const host = 'examplebucket.s3.amazonaws.com';
    const path = '/hushvault/object-1';
    const amzDate = '20260908T012233Z';

    const sign = (payload: Uint8Array) => {
      const payloadHash = sha256Hex(payload);
      return signAwsRequestV4(
        {
          method: 'PUT',
          host,
          path,
          query: '',
          headers: {
            host,
            'x-amz-date': amzDate,
            'x-amz-content-sha256': payloadHash,
          },
          payloadHash,
          amzDate,
        },
        credentials,
      ).authorization;
    };

    expect(sign(new Uint8Array([1]))).not.toBe(sign(new Uint8Array([2])));
  });
});
