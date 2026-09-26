import type {
  Access,
  AccountSession,
  Connection,
  ConnectResult,
} from './contracts';

export type NativeDropboxAccess = {
  accountId: string;
  accountLabel: string;
  accessToken: string;
  expiresAt?: number;
};

export type NativeDropboxSession = {
  connect(): Promise<NativeDropboxAccess>;
  acquire(
    accountId: string,
    interactive: boolean,
  ): Promise<NativeDropboxAccess>;
  disconnect(accountId: string): Promise<void>;
  cancel(): Promise<void>;
};

export class DropboxSessionError extends Error {
  readonly code:
    | 'cancelled'
    | 'consent-required'
    | 'configuration'
    | 'account-mismatch';

  constructor(
    code: DropboxSessionError['code'],
    message = `Dropbox session failed: ${code}`,
  ) {
    super(message);
    this.name = 'DropboxSessionError';
    this.code = code;
  }
}

function hasCode(value: unknown): value is { code?: unknown } {
  return Boolean(value && typeof value === 'object');
}

function normalizeNativeError(error: unknown): unknown {
  if (error instanceof DropboxSessionError) return error;

  const code = hasCode(error) ? error.code : undefined;
  if (
    code === 'cancelled' ||
    code === 'consent-required' ||
    code === 'configuration' ||
    code === 'account-mismatch'
  )
    return new DropboxSessionError(code);

  if (error instanceof Error && error.message.toLowerCase().includes('cancel'))
    return new DropboxSessionError('cancelled');

  return error;
}

function checkedAccess(
  connection: Connection,
  result: NativeDropboxAccess,
): Access {
  if (result.accountId !== connection.accountId)
    throw new DropboxSessionError('account-mismatch', 'account-mismatch');
  if (!result.accessToken)
    throw new DropboxSessionError('consent-required', 'consent-required');

  return {
    token: result.accessToken,
    accountId: result.accountId,
    ...(result.expiresAt === undefined ? {} : { expiresAt: result.expiresAt }),
  };
}

function pendingConnection(result: NativeDropboxAccess): Connection {
  return {
    version: 2,
    id: `dropbox-${result.accountId}`,
    provider: 'dropbox',
    accountId: result.accountId,
    accountLabel: result.accountLabel,
    credentialRef: `dropbox-${result.accountId}`,
    destinationId: 'pending',
  };
}

function cancelledError(): DropboxSessionError {
  return new DropboxSessionError('cancelled', 'Dropbox session was cancelled');
}

function cancelNative(native: NativeDropboxSession): void {
  void native.cancel().catch(() => undefined);
}

export function createDropboxSession(
  native: NativeDropboxSession,
): AccountSession {
  let generation = 0;
  let refreshFlight:
    | {
        generation: number;
        accountId: string;
        promise: Promise<Access>;
      }
    | undefined;

  async function connect(signal: AbortSignal): Promise<ConnectResult> {
    const operationGeneration = ++generation;
    if (signal.aborted) {
      cancelNative(native);
      return { kind: 'cancelled' };
    }

    let aborted = false;
    const onAbort = () => {
      aborted = true;
      ++generation;
      cancelNative(native);
    };
    signal.addEventListener('abort', onAbort, { once: true });

    try {
      const result = await native.connect().catch(error => {
        throw normalizeNativeError(error);
      });
      if (aborted || signal.aborted || generation !== operationGeneration)
        return { kind: 'cancelled' };
      if (!result.accessToken)
        throw new DropboxSessionError('consent-required', 'consent-required');
      return { kind: 'connected', connection: pendingConnection(result) };
    } catch (error) {
      const normalized = normalizeNativeError(error);
      if (
        aborted ||
        signal.aborted ||
        (normalized instanceof DropboxSessionError &&
          normalized.code === 'cancelled')
      )
        return { kind: 'cancelled' };
      throw normalized;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  function acquire(
    connection: Connection,
    interactive: boolean,
  ): Promise<Access> {
    const operationGeneration = generation;
    const currentFlight = refreshFlight;
    if (
      currentFlight &&
      currentFlight.generation === operationGeneration &&
      currentFlight.accountId === connection.accountId
    )
      return currentFlight.promise;

    const promise = (async () => {
      const result = await native
        .acquire(connection.accountId, interactive)
        .catch(error => {
          throw normalizeNativeError(error);
        });
      if (generation !== operationGeneration) throw cancelledError();
      return checkedAccess(connection, result);
    })();

    const flight = {
      generation: operationGeneration,
      accountId: connection.accountId,
      promise,
    };
    refreshFlight = flight;
    void promise
      .then(undefined, () => undefined)
      .then(() => {
        if (refreshFlight === flight) refreshFlight = undefined;
      });
    return promise;
  }

  async function disconnect(connection: Connection): Promise<void> {
    const operationGeneration = ++generation;
    refreshFlight = undefined;
    cancelNative(native);
    await native.disconnect(connection.accountId);
    if (generation !== operationGeneration) throw cancelledError();
  }

  return { connect, acquire, disconnect };
}

export function dropboxPath(key: string): string {
  if (
    typeof key !== 'string' ||
    key.length === 0 ||
    key.startsWith('/') ||
    key.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(key) ||
    key
      .split('/')
      .some(part => part.length === 0 || part === '.' || part === '..')
  )
    throw new DropboxSessionError('configuration', 'configuration');

  return `/${key}`;
}
