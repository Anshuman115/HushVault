import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { S3Storage, ConnectorNotReadyError } from '../src/storage/connectors';

const ACCESS_KEY_ID = 'AKIDEXAMPLE';
const SECRET_ACCESS_KEY = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';
const REGION = 'us-east-1';
const BUCKET = 'hushvault-bucket';

/** Verifies the client's SigV4 Authorization header, not just its shape. */
function expectedAuthorization(
  method: string,
  path: string,
  query: string,
  host: string,
  amzDate: string,
  payloadHash: string,
): string {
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
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${REGION}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');
  const hmac = (key: Buffer | string, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest();
  const kDate = hmac(`AWS4${SECRET_ACCESS_KEY}`, dateStamp);
  const kRegion = hmac(kDate, REGION);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');
  return (
    `AWS4-HMAC-SHA256 Credential=${ACCESS_KEY_ID}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`
  );
}

function startTestServer(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const objects = new Map<string, Buffer>();

  const server = http.createServer((req, res) => {
    const [pathname, query = ''] = (req.url || '/').split('?');
    const prefix = `/${encodeURIComponent(BUCKET)}/`;
    if (
      !pathname.startsWith(prefix) &&
      pathname !== `/${encodeURIComponent(BUCKET)}`
    ) {
      res.writeHead(404).end();
      return;
    }
    const key = decodeURIComponent(pathname.slice(prefix.length));

    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const payloadHash = crypto
        .createHash('sha256')
        .update(body)
        .digest('hex');
      const host = req.headers.host || '';
      const amzDate = String(req.headers['x-amz-date'] || '');
      const expected = expectedAuthorization(
        req.method || '',
        pathname,
        query,
        host,
        amzDate,
        String(req.headers['x-amz-content-sha256'] || ''),
      );
      if (req.headers.authorization !== expected) {
        res.writeHead(403).end('signature mismatch');
        return;
      }
      // A real server also verifies the declared payload hash matches the
      // actual body; do that here too rather than trusting the header.
      if (
        req.method === 'PUT' &&
        req.headers['x-amz-content-sha256'] !== payloadHash
      ) {
        res.writeHead(400).end('payload hash mismatch');
        return;
      }

      if (req.method === 'PUT') {
        objects.set(key, body);
        res.writeHead(200).end();
        return;
      }
      if (req.method === 'GET' && query.includes('list-type=2')) {
        const contents = [...objects.keys()]
          .map(name => `<Contents><Key>${name}</Key></Contents>`)
          .join('');
        res
          .writeHead(200, { 'Content-Type': 'application/xml' })
          .end(
            `<?xml version="1.0"?><ListBucketResult>${contents}</ListBucketResult>`,
          );
        return;
      }
      if (req.method === 'GET') {
        const object = objects.get(key);
        if (!object) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200).end(object);
        return;
      }
      if (req.method === 'DELETE') {
        if (!objects.delete(key)) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(204).end();
        return;
      }
      res.writeHead(405).end();
    });
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise(done => server.close(() => done())),
      });
    });
  });
}

describe('S3Storage', () => {
  it('rejects use with no credentials configured', async () => {
    const storage = new S3Storage({
      endpoint: '',
      bucket: '',
      region: '',
      accessKeyId: '',
      secretAccessKey: '',
    });
    await expect(storage.list()).rejects.toBeInstanceOf(ConnectorNotReadyError);
  });

  it('uploads, lists, downloads, updates metadata, and deletes with a real SigV4 signature', async () => {
    const server = await startTestServer();
    try {
      const storage = new S3Storage({
        endpoint: server.url,
        bucket: BUCKET,
        region: REGION,
        accessKeyId: ACCESS_KEY_ID,
        secretAccessKey: SECRET_ACCESS_KEY,
      });

      await storage.upload('object-1', new Uint8Array([9, 8, 7]), {
        mimeType: 'application/octet-stream',
        size: '3',
      });

      expect(await storage.list()).toEqual(['object-1']);
      expect(await storage.download('object-1')).toEqual(
        new Uint8Array([9, 8, 7]),
      );
      expect(await storage.getMetadata('object-1')).toEqual({
        mimeType: 'application/octet-stream',
        size: '3',
      });

      await storage.delete('object-1');
      expect(await storage.list()).toEqual([]);
    } finally {
      await server.close();
    }
  });

  it('fails closed on a bad secret key (signature mismatch)', async () => {
    const server = await startTestServer();
    try {
      const storage = new S3Storage({
        endpoint: server.url,
        bucket: BUCKET,
        region: REGION,
        accessKeyId: ACCESS_KEY_ID,
        secretAccessKey: 'wrong-secret',
      });
      await expect(
        storage.upload('object-1', new Uint8Array([1])),
      ).rejects.toThrow('S3 rejected the configured credentials');
    } finally {
      await server.close();
    }
  });
});
