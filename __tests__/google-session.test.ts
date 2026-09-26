import {
  GOOGLE_DRIVE_FILE_SCOPE,
  checkedGoogleAccess,
  createGoogleSession,
  type NativeGoogleAccess,
} from '../src/providers/googleSession';
import { resolveGoogleDriveFolder } from '../src/storage/connectors';
import type { Connection } from '../src/providers/contracts';

const savedA = {
  version: 2,
  id: 'connection-a',
  provider: 'google-drive',
  accountId: 'stable-account-a',
  accountName: 'person@example.com',
  accountLabel: 'A',
  credentialRef: 'credential-a',
  destinationId: 'folder-a',
} as Connection & { accountName: string };

const accessForA = {
  accountId: 'stable-account-a',
  accountName: 'person@example.com',
  accountLabel: 'A',
  accessToken: 'access-a',
  grantedScopes: [GOOGLE_DRIVE_FILE_SCOPE],
} as NativeGoogleAccess & { accountName: string };

describe('Google native account session', () => {
  it('rejects a saved-account mismatch before Drive access can be used', () => {
    expect(() =>
      checkedGoogleAccess(savedA, {
        ...accessForA,
        accountId: 'stable-account-b',
        accountName: 'other@example.com',
        accountLabel: 'B',
      }),
    ).toThrow('account-mismatch');
  });

  it('rejects access when the required drive.file scope was not granted', () => {
    expect(() =>
      checkedGoogleAccess(savedA, { ...accessForA, grantedScopes: [] }),
    ).toThrow('consent-required');
  });

  it('settles native cancellation as a cancelled connection result', async () => {
    const session = createGoogleSession({
      connect: jest.fn(async () => {
        throw Object.assign(new Error('user cancelled'), {
          code: 'cancelled',
        });
      }),
      acquire: jest.fn(),
      disconnect: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    });

    await expect(
      session.connect(new AbortController().signal),
    ).resolves.toEqual({ kind: 'cancelled' });
  });

  it('does not allow an account-mismatched reacquisition to proceed', async () => {
    const acquire = jest.fn(async () => ({
      ...accessForA,
      accountId: 'stable-account-b',
      accountName: 'other@example.com',
      accountLabel: 'B',
    }));
    const session = createGoogleSession({
      connect: jest.fn(),
      acquire,
      disconnect: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    });

    await expect(session.acquire(savedA, false)).rejects.toThrow(
      'account-mismatch',
    );
    expect(acquire).toHaveBeenCalledWith('person@example.com', false);
  });

  it('keeps the stable account ID separate from the Android account name', async () => {
    const acquire = jest.fn(async () => accessForA);
    const session = createGoogleSession({
      connect: jest.fn(),
      acquire,
      disconnect: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    });

    await expect(session.acquire(savedA, false)).resolves.toMatchObject({
      accountId: 'stable-account-a',
    });
    expect(acquire).toHaveBeenCalledWith('person@example.com', false);
  });

  it('passes both stable account ID and account name to native revoke', async () => {
    const disconnect = jest.fn(async () => undefined);
    const session = createGoogleSession({
      connect: jest.fn(),
      acquire: jest.fn(),
      disconnect,
      cancel: jest.fn(async () => undefined),
    });

    await expect(session.disconnect(savedA)).resolves.toBeUndefined();
    expect(disconnect).toHaveBeenCalledWith(
      'stable-account-a',
      'person@example.com',
    );
  });

  it('uses the persisted folder ID before searching duplicate names', async () => {
    const fetchImpl = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: 'folder-z',
            name: 'HushVault',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: false,
          }),
          { status: 200 },
        ),
    ) as unknown as jest.MockedFunction<typeof fetch>;

    await expect(
      resolveGoogleDriveFolder('access-a', {
        fetchImpl,
        persistedDestinationId: 'folder-z',
        apiBase: 'https://drive.test/drive/v3',
      }),
    ).resolves.toBe('folder-z');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reuses a persisted folder ID after the folder is renamed', async () => {
    const fetchImpl = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: 'folder-a',
            name: 'Renamed HushVault',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: false,
          }),
          { status: 200 },
        ),
    ) as unknown as jest.MockedFunction<typeof fetch>;

    await expect(
      resolveGoogleDriveFolder('access-a', {
        fetchImpl,
        persistedDestinationId: 'folder-a',
        apiBase: 'https://drive.test/drive/v3',
      }),
    ).resolves.toBe('folder-a');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0][0])).toContain('/files/folder-a?');
  });
});
