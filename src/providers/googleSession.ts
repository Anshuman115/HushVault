import { NativeModules, Platform } from 'react-native';
import { bytesToBase64 } from '../crypto/encoding';
import { secureRandomBytes } from '../crypto/random';
import type {
  Access,
  AccountSession,
  Connection,
  ConnectResult,
} from './contracts';

export const GOOGLE_DRIVE_FILE_SCOPE =
  'https://www.googleapis.com/auth/drive.file';

export type NativeGoogleAccess = {
  accountId: string;
  accountName: string;
  accountLabel: string;
  accessToken: string;
  grantedScopes: string[];
  expiresAt?: number;
};

export type NativeGoogleSession = {
  connect(): Promise<NativeGoogleAccess>;
  acquire(
    accountName: string,
    interactive: boolean,
  ): Promise<NativeGoogleAccess>;
  disconnect(accountId: string, accountName: string): Promise<void>;
  cancel(): Promise<void>;
};

export class GoogleSessionError extends Error {
  readonly code:
    | 'cancelled'
    | 'consent-required'
    | 'unsupported'
    | 'account-mismatch';

  constructor(
    code: GoogleSessionError['code'],
    message = `Google session failed: ${code}`,
  ) {
    super(message);
    this.name = 'GoogleSessionError';
    this.code = code;
  }
}

function isNativeErrorWithCode(value: unknown): value is { code?: unknown } {
  return Boolean(value && typeof value === 'object');
}

function normalizeNativeError(error: unknown): unknown {
  if (error instanceof GoogleSessionError) return error;
  const code = isNativeErrorWithCode(error) ? error.code : undefined;
  if (
    code === 'cancelled' ||
    code === 'consent-required' ||
    code === 'unsupported' ||
    code === 'account-mismatch'
  )
    return new GoogleSessionError(code);
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes('cancel')) return new GoogleSessionError('cancelled');
    if (message.includes('consent') || message.includes('scope'))
      return new GoogleSessionError('consent-required');
  }
  return error;
}

export function checkedGoogleAccess(
  saved: Connection,
  result: NativeGoogleAccess,
): Access {
  if (result.accountId !== saved.accountId)
    throw new GoogleSessionError('account-mismatch', 'account-mismatch');
  if (!result.grantedScopes.includes(GOOGLE_DRIVE_FILE_SCOPE))
    throw new GoogleSessionError('consent-required', 'consent-required');
  if (!result.accessToken)
    throw new GoogleSessionError('consent-required', 'consent-required');
  return {
    token: result.accessToken,
    accountId: result.accountId,
    ...(result.expiresAt === undefined ? {} : { expiresAt: result.expiresAt }),
  };
}

export function checkedNewGoogleAccess(result: NativeGoogleAccess): Access {
  if (!result.grantedScopes.includes(GOOGLE_DRIVE_FILE_SCOPE))
    throw new GoogleSessionError('consent-required', 'consent-required');
  if (!result.accessToken)
    throw new GoogleSessionError('consent-required', 'consent-required');
  return {
    token: result.accessToken,
    accountId: result.accountId,
    ...(result.expiresAt === undefined ? {} : { expiresAt: result.expiresAt }),
  };
}

export async function connectGoogleAccess(
  native: NativeGoogleSession,
  signal?: AbortSignal,
): Promise<NativeGoogleAccess> {
  if (signal?.aborted) {
    await native.cancel().catch(() => undefined);
    throw new GoogleSessionError('cancelled', 'Google sign-in was cancelled');
  }

  let aborted = false;
  const onAbort = () => {
    aborted = true;
    void native.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const result = await native.connect().catch(error => {
      throw normalizeNativeError(error);
    });
    if (aborted)
      throw new GoogleSessionError('cancelled', 'Google sign-in was cancelled');
    checkedNewGoogleAccess(result);
    return result;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

function pendingConnection(result: NativeGoogleAccess): Connection {
  const suffix = bytesToBase64(secureRandomBytes(12))
    .replace(/\+/g, '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  return {
    version: 2,
    id: `google-${suffix}`,
    provider: 'google-drive',
    accountId: result.accountId,
    accountName: result.accountName,
    accountLabel: result.accountLabel,
    credentialRef: `google-${suffix}`,
    destinationId: 'pending',
  };
}

export function connectionForGoogleAccess(
  result: NativeGoogleAccess,
  destinationId: string,
): Connection {
  const connection = pendingConnection(result);
  return { ...connection, destinationId };
}

export function createGoogleSession(
  native: NativeGoogleSession,
): AccountSession {
  return {
    async connect(signal: AbortSignal): Promise<ConnectResult> {
      try {
        const result = await connectGoogleAccess(native, signal);
        return { kind: 'connected', connection: pendingConnection(result) };
      } catch (error) {
        const normalized = normalizeNativeError(error);
        if (
          normalized instanceof GoogleSessionError &&
          normalized.code === 'cancelled'
        )
          return { kind: 'cancelled' };
        throw normalized;
      }
    },

    async acquire(
      connection: Connection,
      interactive: boolean,
    ): Promise<Access> {
      if (!connection.accountName)
        throw new GoogleSessionError(
          'account-mismatch',
          'Google account name is missing; reconnect is required',
        );
      const result = await native
        .acquire(connection.accountName, interactive)
        .catch(error => {
          throw normalizeNativeError(error);
        });
      return checkedGoogleAccess(connection, result);
    },

    async disconnect(connection: Connection): Promise<void> {
      if (!connection.accountName)
        throw new GoogleSessionError(
          'account-mismatch',
          'Google account name is missing; reconnect is required',
        );
      await native.disconnect(connection.accountId, connection.accountName);
    },
  };
}

export function getNativeGoogleSession(): NativeGoogleSession {
  if (Platform.OS !== 'android' || !NativeModules.GoogleDriveAuth)
    throw new GoogleSessionError(
      'unsupported',
      'Google Drive native sign-in is not supported on this device.',
    );
  return NativeModules.GoogleDriveAuth as NativeGoogleSession;
}
