import { Connection, ConnectResult } from './contracts';

export type ConnectionDependencies = {
  verify(connection: Connection, signal: AbortSignal): Promise<void>;
  read(): Promise<Connection | null>;
  write(connection: Connection | null): Promise<void>;
  cleanupCandidate(connection: Connection): Promise<void>;
  disconnectSession(connection: Connection): Promise<void>;
};

export class ConnectionSwitchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectionSwitchError';
  }
}

export class ConnectionRollbackError extends Error {
  readonly originalError: unknown;
  readonly rollbackError: unknown;

  constructor(originalError: unknown, rollbackError: unknown) {
    super(
      'Connection switch rollback failed; active state could not be restored',
    );
    this.name = 'ConnectionRollbackError';
    this.originalError = originalError;
    this.rollbackError = rollbackError;
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted)
    throw new ConnectionSwitchError('Connection switch was cancelled');
}

function isSameCredential(
  candidate: Connection,
  existing: Connection | null,
): boolean {
  return existing?.credentialRef === candidate.credentialRef;
}

function isSameConnection(
  left: Connection | null | undefined,
  right: Connection | null | undefined,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function createConnectionManager(deps: ConnectionDependencies) {
  let generation = 0;
  let queue = Promise.resolve();
  let rollbackBlocked: ConnectionRollbackError | null = null;

  function serialize<T>(action: () => Promise<T>): Promise<T> {
    const next = queue.then(action, action);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async function cleanupCandidate(
    candidate: Connection,
    existing: Connection | null,
  ): Promise<void> {
    if (isSameCredential(candidate, existing)) return;
    let current: Connection | null;
    try {
      current = await deps.read();
    } catch {
      return;
    }
    if (current?.credentialRef === candidate.credentialRef) return;
    try {
      await deps.cleanupCandidate(candidate);
    } catch {
      // The original verification or persistence error is more actionable.
    }
  }

  function switchConnection(
    candidate: ConnectResult,
    signal: AbortSignal,
  ): Promise<ConnectResult> {
    if (candidate.kind === 'cancelled')
      return Promise.resolve({ kind: 'cancelled' });
    if (rollbackBlocked) return Promise.reject(rollbackBlocked);

    const candidateGeneration = ++generation;
    return serialize(async () => {
      if (rollbackBlocked) throw rollbackBlocked;
      const existing = await deps.read();
      try {
        throwIfAborted(signal);
        await deps.verify(candidate.connection, signal);
        throwIfAborted(signal);
        if (candidateGeneration !== generation)
          throw new ConnectionSwitchError('Connection switch was superseded');

        try {
          await deps.write(candidate.connection);
          throwIfAborted(signal);
          const persisted = await deps.read();
          throwIfAborted(signal);
          if (
            candidateGeneration !== generation ||
            !isSameConnection(persisted, candidate.connection)
          )
            throw new ConnectionSwitchError(
              'Connection switch was superseded before commit completed',
            );
        } catch (error) {
          let rollbackError: unknown;
          try {
            await deps.write(existing);
          } catch (restoreError) {
            rollbackError = restoreError;
          }
          let restored: Connection | null | undefined;
          try {
            restored = await deps.read();
          } catch (verifyError) {
            rollbackError ??= verifyError;
          }
          if (
            rollbackError ||
            JSON.stringify(restored) !== JSON.stringify(existing)
          ) {
            rollbackBlocked = new ConnectionRollbackError(
              error,
              rollbackError ??
                new Error('Rollback state did not match active state'),
            );
            throw rollbackBlocked;
          }
          throw error;
        }
        return candidate;
      } catch (error) {
        await cleanupCandidate(candidate.connection, existing);
        throw error;
      }
    });
  }

  function disconnect(): Promise<void> {
    ++generation;
    return serialize(async () => {
      const existing = await deps.read();
      await deps.write(null);
      if (existing) await deps.disconnectSession(existing);
      rollbackBlocked = null;
    });
  }

  return { switchConnection, disconnect };
}
