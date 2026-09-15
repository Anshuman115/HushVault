import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { BoxStorage, ConnectorNotReadyError } from '../src/storage/connectors';

const TOKEN = 'test-access-token';

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function parseMultipart(
  body: Buffer,
  contentType: string,
): { name: string; bytes: Buffer } {
  const boundary = /boundary=([^;]+)/.exec(contentType)?.[1];
  if (!boundary) throw new Error('Multipart boundary missing');
  const parts = body.toString('binary').split(`--${boundary}`);
  const filePart = parts.find(part => part.includes('name="file"'));
  if (!filePart) throw new Error('Multipart file missing');
  const name = /filename="([^"]+)"/.exec(filePart)?.[1];
  if (!name) throw new Error('Multipart filename missing');
  const contentStart = filePart.indexOf('\r\n\r\n') + 4;
  const content = filePart.slice(contentStart).replace(/\r\n$/, '');
  return { name, bytes: Buffer.from(content, 'binary') };
}

function startServer(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const files = new Map<string, { id: string; bytes: Buffer }>();
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(401).end();
      return;
    }
    const pathname = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && pathname === '/folders/folder-1/items') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(
        JSON.stringify({
          entries: [...files].map(([name, file]) => ({
            id: file.id,
            name,
            type: 'file',
          })),
        }),
      );
      return;
    }
    if (
      req.method === 'POST' &&
      /^\/files(?:\/[^/]+)?\/content\/?$/.test(pathname)
    ) {
      const parsed = parseMultipart(
        await readBody(req),
        String(req.headers['content-type']),
      );
      const id = `box-${parsed.name}`;
      files.set(parsed.name, { id, bytes: parsed.bytes });
      res
        .writeHead(201, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ entries: [{ id, name: parsed.name }] }));
      return;
    }
    const contentMatch = /^\/files\/([^/]+)\/content$/.exec(pathname);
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
    const deleteMatch = /^\/files\/([^/]+)$/.exec(pathname);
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

describe('BoxStorage', () => {
  it('rejects use with no credentials configured', async () => {
    const storage = new BoxStorage({ accessToken: '', folderId: 'folder-1' });
    await expect(storage.list()).rejects.toBeInstanceOf(ConnectorNotReadyError);
  });

  it('uploads, lists, downloads, updates metadata, and deletes Box objects', async () => {
    const server = await startServer();
    try {
      const storage = new BoxStorage({
        accessToken: TOKEN,
        folderId: 'folder-1',
        apiBase: server.url,
        uploadBase: server.url,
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
      const storage = new BoxStorage({
        accessToken: 'wrong-token',
        folderId: 'folder-1',
        apiBase: server.url,
        uploadBase: server.url,
      });
      await expect(storage.list()).rejects.toThrow(
        'Box rejected the configured access token',
      );
    } finally {
      await server.close();
    }
  });
});
