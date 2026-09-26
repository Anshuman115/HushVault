import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  GoogleDriveStorage,
  ConnectorNotReadyError,
} from '../src/storage/connectors';

const ACCESS_TOKEN = 'test-access-token';
const FOLDER_ID = 'folder-1';

type StoredFile = {
  id: string;
  name: string;
  properties: Record<string, string>;
  bytes: Buffer;
};

/**
 * A minimal Drive-v3-shaped server: list/lookup via `files.list`, multipart
 * create/update, `alt=media` download, PATCH metadata, DELETE.
 */
function startTestServer(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const files = new Map<string, StoredFile>();
  let nextId = 1;

  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${ACCESS_TOKEN}`) {
      res.writeHead(401).end();
      return;
    }
    const [pathname, rawQuery = ''] = (req.url || '/').split('?');
    const query = new URLSearchParams(rawQuery);

    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);

      if (req.method === 'GET' && pathname === '/files') {
        const q = query.get('q') || '';
        const nameMatch = /name = '([^']+)'/.exec(q);
        const matches = [...files.values()].filter(file =>
          nameMatch ? file.name === nameMatch[1] : true,
        );
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({
            files: matches.map(file => ({
              id: file.id,
              name: file.name,
              properties: file.properties,
            })),
          }),
        );
        return;
      }

      if (req.method === 'GET' && /^\/files\/[^/]+$/.test(pathname)) {
        const id = pathname.split('/').pop()!;
        const file = files.get(id);
        if (!file) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200).end(file.bytes);
        return;
      }

      if (req.method === 'POST' && pathname === '/files') {
        const parsed = parseMultipart(body);
        const id = String(nextId++);
        files.set(id, {
          id,
          name: parsed.metadata.name,
          properties: parsed.metadata.properties || {},
          bytes: parsed.content,
        });
        res.writeHead(200).end(JSON.stringify({ id }));
        return;
      }

      if (req.method === 'PATCH' && /^\/files\/[^/]+$/.test(pathname)) {
        const id = pathname.split('/').pop()!;
        const file = files.get(id);
        if (!file) {
          res.writeHead(404).end();
          return;
        }
        if (req.headers['content-type']?.includes('multipart/related')) {
          const parsed = parseMultipart(body);
          file.bytes = parsed.content;
          if (parsed.metadata.properties)
            file.properties = parsed.metadata.properties;
        } else {
          const update = JSON.parse(body.toString('utf8')) as {
            properties?: Record<string, string>;
          };
          if (update.properties) file.properties = update.properties;
        }
        res.writeHead(200).end(JSON.stringify({ id }));
        return;
      }

      if (req.method === 'DELETE' && /^\/files\/[^/]+$/.test(pathname)) {
        const id = pathname.split('/').pop()!;
        if (!files.delete(id)) {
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

function parseMultipart(body: Buffer): {
  metadata: {
    name: string;
    parents?: string[];
    properties?: Record<string, string>;
  };
  content: Buffer;
} {
  const text = body.toString('binary');
  const boundaryMatch = /^--(\S+)/.exec(text);
  const boundary = boundaryMatch![1];
  const parts = text
    .split(`--${boundary}`)
    .filter(part => part.trim() && part.trim() !== '--');
  const metadataPart = parts.find(part => part.includes('application/json'))!;
  const contentPart = parts.find(part =>
    part.includes('application/octet-stream'),
  )!;
  const metadataJson = metadataPart.split('\r\n\r\n')[1].trim();
  const contentStart = contentPart.indexOf('\r\n\r\n') + 4;
  const contentBinary = contentPart.slice(contentStart).replace(/\r\n$/, '');
  return {
    metadata: JSON.parse(metadataJson),
    content: Buffer.from(contentBinary, 'binary'),
  };
}

describe('GoogleDriveStorage', () => {
  it('rejects use with no credentials configured', async () => {
    const storage = new GoogleDriveStorage({ folderId: '' });
    await expect(storage.list()).rejects.toBeInstanceOf(ConnectorNotReadyError);
  });

  it('uploads, lists, downloads, updates metadata, and deletes against a Drive-v3-shaped server', async () => {
    const server = await startTestServer();
    try {
      const storage = new GoogleDriveStorage({
        folderId: FOLDER_ID,
        accessToken: ACCESS_TOKEN,
        apiBase: `${server.url}`,
        uploadBase: `${server.url}`,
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
    const server = await startTestServer();
    try {
      const storage = new GoogleDriveStorage({
        folderId: FOLDER_ID,
        accessToken: 'wrong-token',
        apiBase: `${server.url}`,
        uploadBase: `${server.url}`,
      });
      await expect(storage.list()).rejects.toThrow(
        'Google Drive rejected the configured access token',
      );
    } finally {
      await server.close();
    }
  });
});
