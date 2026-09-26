import type {
  Access,
  AccountSession,
  Connection,
  ConnectResult,
} from './contracts';

export type NativeMicrosoftAccess = {
  accountId: string;
  accountName: string;
  accountLabel: string;
  accessToken: string;
  grantedScopes?: string[];
  expiresAt?: number;
};

export type NativeMicrosoftSession = {
  connect(): Promise<NativeMicrosoftAccess>;
  acquire(
    accountName: string,
    interactive: boolean,
  ): Promise<NativeMicrosoftAccess>;
  disconnect(accountName: string): Promise<void>;
  cancel(): Promise<void>;
};

export class MicrosoftSessionError extends Error {
  readonly code:
    | 'cancelled'
    | 'consent-required'
    | 'interaction-required'
    | 'forbidden'
    | 'configuration'
    | 'account-mismatch';

  constructor(
    code: MicrosoftSessionError['code'],
    message = `Microsoft session failed: ${code}`,
  ) {
    super(message);
    this.name = 'MicrosoftSessionError';
    this.code = code;
  }
}

function errorCode(error: unknown): unknown {
  return error && typeof error === 'object' && 'code' in error
    ? (error as { code?: unknown }).code
    : undefined;
}

function normalizeError(error: unknown): unknown {
  if (error instanceof MicrosoftSessionError) return error;
  const code = errorCode(error);
  if (code === 'cancelled') return new MicrosoftSessionError('cancelled');
  if (code === 'interaction_required' || code === 'consent-required')
    return new MicrosoftSessionError(
      'interaction-required',
      'interaction-required',
    );
  if (code === 'AADSTS53003' || code === 'forbidden')
    return new MicrosoftSessionError('forbidden', 'tenant-denied');
  return error;
}

function accessFor(
  connection: Connection,
  value: NativeMicrosoftAccess,
): Access {
  if (value.accountId !== connection.accountId)
    throw new MicrosoftSessionError('account-mismatch', 'account-mismatch');
  if (!value.accessToken)
    throw new MicrosoftSessionError('consent-required', 'consent-required');
  return {
    token: value.accessToken,
    accountId: value.accountId,
    ...(value.expiresAt === undefined ? {} : { expiresAt: value.expiresAt }),
  };
}

function pendingConnection(value: NativeMicrosoftAccess): Connection {
  return {
    version: 2,
    id: `microsoft-${value.accountId}`,
    provider: 'onedrive',
    accountId: value.accountId,
    accountName: value.accountName,
    accountLabel: value.accountLabel,
    credentialRef: `microsoft-${value.accountId}`,
    destinationId: 'pending',
  };
}

export function createMicrosoftSession(
  native: NativeMicrosoftSession,
): AccountSession {
  let generation = 0;
  let flight:
    | { generation: number; accountId: string; promise: Promise<Access> }
    | undefined;

  async function connect(signal: AbortSignal): Promise<ConnectResult> {
    const operation = ++generation;
    if (signal.aborted) {
      await native.cancel().catch(() => undefined);
      return { kind: 'cancelled' };
    }
    let aborted = false;
    let resolveAbort: (() => void) | undefined;
    const onAbort = () => {
      aborted = true;
      ++generation;
      native.cancel().catch(() => undefined);
      resolveAbort?.();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      const result = await Promise.race([
        native
          .connect()
          .then(value => {
            if (aborted || signal.aborted || generation !== operation)
              return undefined as never;
            return value;
          })
          .catch(error => {
            if (aborted || signal.aborted || generation !== operation)
              return undefined as never;
            throw normalizeError(error);
          }),
        new Promise<NativeMicrosoftAccess>(resolve => {
          resolveAbort = () => resolve(undefined as never);
        }),
      ]);
      if (aborted || signal.aborted || generation !== operation)
        return { kind: 'cancelled' };
      if (!result?.accessToken)
        throw new MicrosoftSessionError('consent-required', 'consent-required');
      return { kind: 'connected', connection: pendingConnection(result) };
    } catch (error) {
      const normalized = normalizeError(error);
      if (
        aborted ||
        signal.aborted ||
        (normalized instanceof MicrosoftSessionError &&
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
    if (!connection.accountName)
      return Promise.reject(
        new MicrosoftSessionError(
          'configuration',
          'Microsoft account is missing',
        ),
      );
    const operation = generation;
    if (
      flight &&
      flight.generation === operation &&
      flight.accountId === connection.accountId
    )
      return flight.promise;
    const promise = (async () => {
      try {
        const result = await native.acquire(
          connection.accountName!,
          interactive,
        );
        if (generation !== operation)
          throw new MicrosoftSessionError(
            'cancelled',
            'Microsoft session was cancelled',
          );
        return accessFor(connection, result);
      } catch (error) {
        throw normalizeError(error);
      }
    })();
    const current = {
      generation: operation,
      accountId: connection.accountId,
      promise,
    };
    flight = current;
    promise
      .then(undefined, () => undefined)
      .then(() => {
        if (flight === current) flight = undefined;
      })
      .catch(() => undefined);
    return promise;
  }

  async function disconnect(connection: Connection): Promise<void> {
    if (!connection.accountName)
      throw new MicrosoftSessionError(
        'configuration',
        'Microsoft account is missing',
      );
    const operation = ++generation;
    flight = undefined;
    await native.cancel().catch(() => undefined);
    await native.disconnect(connection.accountName);
    if (generation !== operation)
      throw new MicrosoftSessionError(
        'cancelled',
        'Microsoft session was cancelled',
      );
  }

  return { connect, acquire, disconnect };
}
