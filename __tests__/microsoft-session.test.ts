import {
  createMicrosoftSession,
  MicrosoftSessionError,
  type NativeMicrosoftAccess,
} from '../src/providers/microsoftSession';
import { oneDriveAppRootUrl } from '../src/providers/oneDriveRoot';
import type { Connection } from '../src/providers/contracts';

const savedAccount = {
  version: 2,
  id: 'connection-microsoft-a',
  provider: 'onedrive',
  accountId: 'home-account-a',
  accountName: 'person@example.com',
  accountLabel: 'Person',
  credentialRef: 'credential-microsoft-a',
  destinationId: 'approot-a',
} as Connection & { accountName: string };

const accessForSavedAccount: NativeMicrosoftAccess = {
  accountId: 'home-account-a',
  accountName: 'person@example.com',
  accountLabel: 'Person',
  accessToken: 'access-token-a',
  grantedScopes: ['Files.ReadWrite.AppFolder', 'User.Read'],
};

describe('Microsoft OneDrive account session', () => {
  it('returns the Microsoft Graph special app-folder URL', () => {
    expect(oneDriveAppRootUrl()).toBe(
      'https://graph.microsoft.com/v1.0/me/drive/special/approot',
    );
  });

  it('returns cancelled and ignores a late native result after abort', async () => {
    let resolveConnect!: (value: NativeMicrosoftAccess) => void;
    const connect = jest.fn(
      () =>
        new Promise<NativeMicrosoftAccess>(resolve => {
          resolveConnect = resolve;
        }),
    );
    const cancel = jest.fn(async () => undefined);
    const session = createMicrosoftSession({
      connect,
      acquire: jest.fn(),
      disconnect: jest.fn(async () => undefined),
      cancel,
    });
    const controller = new AbortController();
    const pending = session.connect(controller.signal);

    controller.abort();

    await expect(pending).resolves.toEqual({ kind: 'cancelled' });
    expect(cancel).toHaveBeenCalledTimes(1);
    resolveConnect(accessForSavedAccount);
    await Promise.resolve();
  });

  it('rejects access for a different Microsoft home account ID', async () => {
    const acquire = jest.fn(async () => ({
      ...accessForSavedAccount,
      accountId: 'home-account-b',
    }));
    const session = createMicrosoftSession({
      connect: jest.fn(),
      acquire,
      disconnect: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    });

    await expect(session.acquire(savedAccount, false)).rejects.toMatchObject({
      code: 'account-mismatch',
    });
    expect(acquire).toHaveBeenCalledWith('person@example.com', false);
  });

  it('maps tenant policy denial to a sanitized forbidden error', async () => {
    const secret = 'do-not-leak-access-token';
    const acquire = jest.fn(async () => {
      throw {
        code: 'AADSTS53003',
        message: `tenant blocked ${secret}`,
      };
    });
    const session = createMicrosoftSession({
      connect: jest.fn(),
      acquire,
      disconnect: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    });

    const error = await session
      .acquire(savedAccount, true)
      .catch(value => value);
    expect(error).toBeInstanceOf(MicrosoftSessionError);
    expect(error).toMatchObject({ code: 'forbidden' });
    expect(error.message).toContain('tenant-denied');
    expect(error.message).not.toContain(secret);
  });

  it('keeps silent acquisition silent and reports when interaction is required', async () => {
    const acquire = jest.fn(
      async (_accountName: string, interactive: boolean) => {
        if (!interactive) throw { code: 'interaction_required' };
        return accessForSavedAccount;
      },
    );
    const session = createMicrosoftSession({
      connect: jest.fn(),
      acquire,
      disconnect: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    });

    await expect(session.acquire(savedAccount, false)).rejects.toMatchObject({
      code: 'interaction-required',
    });
    await expect(session.acquire(savedAccount, true)).resolves.toMatchObject({
      accountId: 'home-account-a',
      token: 'access-token-a',
    });
    expect(acquire).toHaveBeenNthCalledWith(1, 'person@example.com', false);
    expect(acquire).toHaveBeenNthCalledWith(2, 'person@example.com', true);
  });
});
