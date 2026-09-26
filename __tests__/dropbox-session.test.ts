import {
  createDropboxSession,
  dropboxPath,
  type NativeDropboxAccess,
  type NativeDropboxSession,
} from '../src/providers/dropboxSession';
import type { Connection } from '../src/providers/contracts';

const saved = {
  version: 2,
  id: 'dropbox-connection-a',
  provider: 'dropbox',
  accountId: 'dropbox-account-a',
  accountLabel: 'Dropbox A',
  credentialRef: 'dropbox-credential-a',
  destinationId: 'dropbox-destination-a',
} satisfies Connection;

const access: NativeDropboxAccess = {
  accountId: 'dropbox-account-a',
  accountLabel: 'Dropbox A',
  accessToken: 'access-token-a',
  expiresAt: 123_456,
};

function nativeSession(
  overrides: Partial<NativeDropboxSession> = {},
): NativeDropboxSession {
  return {
    connect: jest.fn(async () => access),
    acquire: jest.fn(async () => access),
    disconnect: jest.fn(async () => undefined),
    cancel: jest.fn(async () => undefined),
    ...overrides,
  };
}

describe('Dropbox session kernel', () => {
  it('returns a rooted path for a valid vault key', () => {
    expect(dropboxPath('vaults/a/objects/b')).toBe('/vaults/a/objects/b');
  });

  it.each([
    '',
    '/vaults/a',
    'vaults//a',
    'vaults/./a',
    'vaults/../a',
    'vaults/a/objects/../../secret',
    'vaults/a\\objects/b',
    'vaults/a/objects/b\n',
  ])('rejects malformed path key %j', key => {
    expect(() => dropboxPath(key)).toThrow('configuration');
  });

  it('fences an aborted connect and asks native code to cancel', async () => {
    let finishConnect!: (value: NativeDropboxAccess) => void;
    const native = nativeSession({
      connect: jest.fn(
        () =>
          new Promise<NativeDropboxAccess>(resolve => {
            finishConnect = resolve;
          }),
      ),
    });
    const session = createDropboxSession(native);
    const controller = new AbortController();
    const pending = session.connect(controller.signal);

    controller.abort();
    finishConnect(access);

    await expect(pending).resolves.toEqual({ kind: 'cancelled' });
    expect(native.cancel).toHaveBeenCalledTimes(1);
  });

  it('fences an acquire result after the session generation changes', async () => {
    let finishAcquire!: (value: NativeDropboxAccess) => void;
    const native = nativeSession({
      acquire: jest.fn(
        () =>
          new Promise<NativeDropboxAccess>(resolve => {
            finishAcquire = resolve;
          }),
      ),
    });
    const session = createDropboxSession(native);
    const pending = session.acquire(saved, false);

    const disconnect = session.disconnect(saved);
    finishAcquire(access);

    await expect(disconnect).resolves.toBeUndefined();
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('rejects access from a different Dropbox account', async () => {
    const acquire = jest.fn(async () => ({
      ...access,
      accountId: 'dropbox-account-b',
      accountLabel: 'Dropbox B',
    }));
    const session = createDropboxSession(nativeSession({ acquire }));

    await expect(session.acquire(saved, false)).rejects.toMatchObject({
      code: 'account-mismatch',
    });
    expect(acquire).toHaveBeenCalledWith('dropbox-account-a', false);
  });

  it('shares one silent refresh flight for concurrent acquisition', async () => {
    let finishAcquire!: (value: NativeDropboxAccess) => void;
    const acquire = jest.fn(
      () =>
        new Promise<NativeDropboxAccess>(resolve => {
          finishAcquire = resolve;
        }),
    );
    const session = createDropboxSession(nativeSession({ acquire }));

    const first = session.acquire(saved, false);
    const second = session.acquire(saved, false);
    await Promise.resolve();

    expect(acquire).toHaveBeenCalledTimes(1);
    finishAcquire(access);

    await expect(Promise.all([first, second])).resolves.toEqual([
      {
        token: access.accessToken,
        accountId: access.accountId,
        expiresAt: access.expiresAt,
      },
      {
        token: access.accessToken,
        accountId: access.accountId,
        expiresAt: access.expiresAt,
      },
    ]);
  });
});
