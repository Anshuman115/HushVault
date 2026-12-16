import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  WebDavStorage,
  ConnectorNotReadyError,
} from '../src/storage/connectors';

const USERNAME = 'hushvault';
const APP_PASSWORD = 'test-app-password';

/**
 * A minimal but real WebDAV-shaped HTTP server (Basic auth, PUT/GET/DELETE,
 * PROPFIND Depth:1 listing) so the client is proven against real HTTP, not
 * a mock of itself.
 */
function startTestServer(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const objects = new Map<string, Buffer>();

  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization || '';
    const expected = `Basic ${Buffer.from(
      `${USERNAME}:${APP_PASSWORD}`,
    ).toString('base64')}`;
    if (auth !== expected) {
      res.writeHead(401).end('unauthorized');
      return;
    }

    const name = decodeURIComponent((req.url || '/').replace(/^\/+/, ''));

    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        objects.set(name, Buffer.concat(chunks));
        res.writeHead(201).end();
      });
      return;
    }
    if (req.method === 'GET') {
      const object = objects.get(name);
      if (!object) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200).end(object);
      return;
    }
    if (req.method === 'DELETE') {
      if (!objects.delete(name)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'PROPFIND') {
      const hrefs = [...objects.keys()]
        .map(
          key =>
            `<D:response><D:href>/${encodeURIComponent(
              key,
            )}</D:href></D:response>`,
        )
        .join('');
      res
        .writeHead(207, { 'Content-Type': 'application/xml' })
        .end(
          `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${hrefs}</D:multistatus>`,
        );
      return;
    }
    res.writeHead(405).end('method not allowed');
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

describe('WebDavStorage', () => {
  it('rejects use with no credentials configured', async () => {
    const storage = new WebDavStorage({
      endpoint: '',
      username: '',
      appPassword: '',
    });
    await expect(storage.list()).rejects.toBeInstanceOf(ConnectorNotReadyError);
  });

  it('uploads, lists, downloads, updates metadata, and deletes against a real WebDAV server', async () => {
    const server = await startTestServer();
    try {
      const storage = new WebDavStorage({
        endpoint: server.url,
        username: USERNAME,
        appPassword: APP_PASSWORD,
      });

      await storage.upload('object-1', new Uint8Array([1, 2, 3]), {
        mimeType: 'application/octet-stream',
        size: '3',
      });

      expect(await storage.list()).toEqual(['object-1']);
      expect(await storage.download('object-1')).toEqual(
        new Uint8Array([1, 2, 3]),
      );
      expect(await storage.getMetadata('object-1')).toEqual({
        mimeType: 'application/octet-stream',
        size: '3',
      });

      await storage.setMetadata('object-1', {
        mimeType: 'video/mp4',
        size: '3',
      });
      expect(await storage.getMetadata('object-1')).toEqual({
        mimeType: 'video/mp4',
        size: '3',
      });

      await storage.delete('object-1');
      expect(await storage.list()).toEqual([]);
      await expect(storage.download('object-1')).rejects.toThrow(
        'WebDAV download failed',
      );
    } finally {
      await server.close();
    }
  });

  it('fails closed on wrong credentials', async () => {
    const server = await startTestServer();
    try {
      const storage = new WebDavStorage({
        endpoint: server.url,
        username: USERNAME,
        appPassword: 'wrong-password',
      });
      await expect(storage.list()).rejects.toThrow(
        'WebDAV rejected the configured credentials',
      );
    } finally {
      await server.close();
    }
  });
});
