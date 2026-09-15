import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  ConnectorNotReadyError,
  OneDriveStorage,
} from '../src/storage/connectors';

const TOKEN = 'test-access-token';

function startServer(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const files = new Map<string, { id: string; bytes: Buffer }>();
  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(401).end();
      return;
    }
    const pathname = (req.url || '/').split('?')[0];
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (
        req.method === 'GET' &&
        pathname === '/me/drive/root:/HushVault:/children'
      ) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({
            value: [...files].map(([name, file]) => ({ id: file.id, name })),
          }),
        );
        return;
      }
      const uploadMatch =
        /^\/me\/drive\/root:\/HushVault\/([^/]+):\/content$/.exec(pathname);
      if (req.method === 'PUT' && uploadMatch) {
        const name = decodeURIComponent(uploadMatch[1]);
        const id = `drive-${name}`;
        files.set(name, { id, bytes: body });
        res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ id, name }));
        return;
      }
      const contentMatch = /^\/me\/drive\/items\/([^/]+)\/content$/.exec(
        pathname,
      );
      if (req.method === 'GET' && contentMatch) {
        const file = [...files.values()].find(
          item => item.id === contentMatch[1],
        );
        if (!file) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200).end(file.bytes);
        return;
      }
      const deleteMatch = /^\/me\/drive\/items\/([^/]+)$/.exec(pathname);
      if (req.method === 'DELETE' && deleteMatch) {
        const entry = [...files.entries()].find(
          ([, file]) => file.id === deleteMatch[1],
        );
        if (!entry) {
          res.writeHead(404).end();
          return;
        }
        files.delete(entry[0]);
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

describe('OneDriveStorage', () => {
  it('rejects use with no credentials configured', async () => {
    const storage = new OneDriveStorage({
      accessToken: '',
      rootPath: 'HushVault',
    });
    await expect(storage.list()).rejects.toBeInstanceOf(ConnectorNotReadyError);
  });

  it('uploads, lists, downloads, updates metadata, and deletes OneDrive objects', async () => {
    const server = await startServer();
    try {
      const storage = new OneDriveStorage({
        accessToken: TOKEN,
        rootPath: 'HushVault',
        apiBase: server.url,
      });
      await storage.upload('object-1', new Uint8Array([4, 5, 6]), {
        mimeType: 'image/jpeg',
        size: '3',
      });
      expect(await storage.list()).toEqual(['object-1']);
      expect(await storage.download('object-1')).toEqual(
        new Uint8Array([4, 5, 6]),
      );
      expect(await storage.getMetadata('object-1')).toEqual({
        mimeType: 'image/jpeg',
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
    } finally {
      await server.close();
    }
  });

  it('fails closed on a bad access token', async () => {
    const server = await startServer();
    try {
      const storage = new OneDriveStorage({
        accessToken: 'wrong-token',
        rootPath: 'HushVault',
        apiBase: server.url,
      });
      await expect(storage.list()).rejects.toThrow(
        'OneDrive rejected the configured access token',
      );
    } finally {
      await server.close();
    }
  });
});
