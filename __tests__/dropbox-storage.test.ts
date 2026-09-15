import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DropboxStorage,
  ConnectorNotReadyError,
} from '../src/storage/connectors';

const ACCESS_TOKEN = 'test-dropbox-token';

/** A minimal Dropbox-API-v2-shaped server for upload/download/list/delete. */
function startTestServer(): Promise<{
  url: string;
  close: () => Promise<void>;
  paths: Set<string>;
}> {
  const files = new Map<string, Buffer>();
  const paths = new Set<string>();

  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${ACCESS_TOKEN}`) {
      res.writeHead(401).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);

      if (req.url === '/files/upload') {
        const arg = JSON.parse(String(req.headers['dropbox-api-arg']));
        paths.add(arg.path);
        files.set(arg.path, body);
        res.writeHead(200).end(JSON.stringify({ name: arg.path }));
        return;
      }
      if (req.url === '/files/download') {
        const arg = JSON.parse(String(req.headers['dropbox-api-arg']));
        const file = files.get(arg.path);
        if (!file) {
          res.writeHead(409).end();
          return;
        }
        res.writeHead(200).end(file);
        return;
      }
      if (req.url === '/files/list_folder') {
        const entries = [...files.keys()].map(path => ({
          name: path.replace(/^\//, ''),
          '.tag': 'file',
        }));
        res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ entries }));
        return;
      }
      if (req.url === '/files/delete_v2') {
        const { path } = JSON.parse(body.toString('utf8')) as { path: string };
        if (!files.delete(path)) {
          res.writeHead(409).end();
          return;
        }
        res.writeHead(200).end(JSON.stringify({}));
        return;
      }
      res.writeHead(404).end();
    });
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise(done => server.close(() => done())),
        paths,
      });
    });
  });
}

describe('DropboxStorage', () => {
  it('rejects use with no credentials configured', async () => {
    const storage = new DropboxStorage({ accessToken: '' });
    await expect(storage.list()).rejects.toBeInstanceOf(ConnectorNotReadyError);
  });

  it('uploads, lists, downloads, updates metadata, and deletes against a Dropbox-v2-shaped server', async () => {
    const server = await startTestServer();
    try {
      const storage = new DropboxStorage({
        accessToken: ACCESS_TOKEN,
        apiBase: server.url,
        contentBase: server.url,
      });

      await storage.upload('object-1', new Uint8Array([7, 7, 7]), {
        mimeType: 'video/mp4',
        size: '3',
      });

      expect(await storage.list()).toEqual(['object-1']);
      expect(await storage.download('object-1')).toEqual(
        new Uint8Array([7, 7, 7]),
      );
      expect(await storage.getMetadata('object-1')).toEqual({
        mimeType: 'video/mp4',
        size: '3',
      });

      await storage.delete('object-1');
      expect(await storage.list()).toEqual([]);
    } finally {
      await server.close();
    }
  });

  it('fails closed on a bad access token', async () => {
    const server = await startTestServer();
    try {
      const storage = new DropboxStorage({
        accessToken: 'wrong-token',
        apiBase: server.url,
        contentBase: server.url,
      });
      await expect(storage.list()).rejects.toThrow(
        'Dropbox rejected the configured access token',
      );
    } finally {
      await server.close();
    }
  });

  it('keeps encrypted objects inside the configured root path', async () => {
    const server = await startTestServer();
    try {
      const storage = new DropboxStorage({
        accessToken: ACCESS_TOKEN,
        rootPath: '/HushVault',
        apiBase: server.url,
        contentBase: server.url,
      });
      await storage.upload('object-1', new Uint8Array([1, 2, 3]));
      expect(await storage.list()).toEqual(['object-1']);
      expect(await storage.download('object-1')).toEqual(
        new Uint8Array([1, 2, 3]),
      );
      expect(server.paths).toEqual(
        new Set(['/HushVault/object-1', '/HushVault/object-1.meta.json']),
      );
    } finally {
      await server.close();
    }
  });
});
