import { Connection, ConnectResult } from '../src/providers/contracts';
import {
  ConnectionRollbackError,
  createConnectionManager,
} from '../src/providers/connectionManager';

const existing: Connection = {
  version: 2,
  id: 'old-connection',
  provider: 'google-drive',
  accountId: 'account-a',
  accountLabel: 'A',
  credentialRef: 'secure-old',
  destinationId: 'folder-old',
};

const candidate: Connection = {
  ...existing,
  id: 'new-connection',
  accountId: 'account-b',
  accountLabel: 'B',
  credentialRef: 'secure-new',
  destinationId: 'folder-new',
};

function connected(connection: Connection): ConnectResult {
  return { kind: 'connected', connection };
}

function createDeps() {
  let stored: Connection | null = existing;
  return {
    verify: jest.fn(async () => undefined),
    read: jest.fn(async () => stored),
    write: jest.fn(async (connection: Connection | null) => {
      stored = connection;
    }),
    cleanupCandidate: jest.fn(async () => undefined),
    disconnectSession: jest.fn(async () => undefined),
    getStored: () => stored,
    setStored: (connection: Connection | null) => {
      stored = connection;
    },
  };
}

test('preserves the active connection and cleans a failed candidate', async () => {
  const deps = createDeps();
  deps.verify.mockRejectedValueOnce(new Error('network unavailable'));
  const manager = createConnectionManager(deps);

  await expect(
    manager.switchConnection(
      connected(candidate),
      new AbortController().signal,
    ),
  ).rejects.toThrow('network unavailable');

  expect(deps.getStored()).toEqual(existing);
  expect(deps.cleanupCandidate).toHaveBeenCalledWith(candidate);
  expect(deps.cleanupCandidate).not.toHaveBeenCalledWith(existing);
});

test('returns a cancelled result without touching the active connection', async () => {
  const deps = createDeps();
  const manager = createConnectionManager(deps);

  await expect(
    manager.switchConnection(
      { kind: 'cancelled' },
      new AbortController().signal,
    ),
  ).resolves.toEqual({ kind: 'cancelled' });

  expect(deps.verify).not.toHaveBeenCalled();
  expect(deps.write).not.toHaveBeenCalled();
  expect(deps.getStored()).toEqual(existing);
});

test('rolls back the active connection when the candidate write fails', async () => {
  const deps = createDeps();
  deps.write.mockImplementationOnce(async () => {
    throw new Error('secure store unavailable');
  });
  const manager = createConnectionManager(deps);

  await expect(
    manager.switchConnection(
      connected(candidate),
      new AbortController().signal,
    ),
  ).rejects.toThrow('secure store unavailable');

  expect(deps.getStored()).toEqual(existing);
  expect(deps.write).toHaveBeenNthCalledWith(2, existing);
  expect(deps.cleanupCandidate).toHaveBeenCalledWith(candidate);
});

test('surfaces a partial-write rollback failure and keeps the live candidate protected', async () => {
  const deps = createDeps();
  deps.write.mockImplementation(async connection => {
    if (connection === candidate) {
      deps.setStored(candidate);
      throw new Error('candidate write failed after mutation');
    }
    throw new Error('rollback write failed');
  });
  const manager = createConnectionManager(deps);

  const failure = manager.switchConnection(
    connected(candidate),
    new AbortController().signal,
  );
  const rollbackFailure = await failure.catch(error => error);
  expect(rollbackFailure).toBeInstanceOf(ConnectionRollbackError);
  expect(rollbackFailure.rollbackError).toMatchObject({
    message: 'rollback write failed',
  });

  const laterCandidate = {
    ...candidate,
    id: 'later-candidate',
    credentialRef: 'secure-later',
  };
  await expect(
    manager.switchConnection(
      connected(laterCandidate),
      new AbortController().signal,
    ),
  ).rejects.toBeInstanceOf(ConnectionRollbackError);

  expect(deps.cleanupCandidate).not.toHaveBeenCalled();
  expect(deps.verify).toHaveBeenCalledTimes(1);
});

test('blocks a switch that was queued before rollback became unrecoverable', async () => {
  const deps = createDeps();
  let rollbackStarted!: () => void;
  const rollbackInFlight = new Promise<void>(resolve => {
    rollbackStarted = resolve;
  });
  let releaseRollback!: () => void;
  const rollbackGate = new Promise<void>(resolve => {
    releaseRollback = resolve;
  });
  deps.write.mockImplementation(async connection => {
    if (connection === candidate) {
      deps.setStored(candidate);
      throw new Error('candidate write failed after mutation');
    }
    if (connection === existing) {
      rollbackStarted();
      await rollbackGate;
      throw new Error('rollback write failed');
    }
    deps.setStored(connection);
  });
  const manager = createConnectionManager(deps);
  const first = manager.switchConnection(
    connected(candidate),
    new AbortController().signal,
  );
  await rollbackInFlight;

  const laterCandidate = {
    ...candidate,
    id: 'later-candidate',
    credentialRef: 'secure-later',
  };
  const second = manager.switchConnection(
    connected(laterCandidate),
    new AbortController().signal,
  );
  releaseRollback();

  await expect(first).rejects.toBeInstanceOf(ConnectionRollbackError);
  await expect(second).rejects.toBeInstanceOf(ConnectionRollbackError);
  expect(deps.verify).toHaveBeenCalledTimes(1);
  expect(deps.getStored()).toEqual(candidate);
});

test('does not commit when disconnect invalidates verification in flight', async () => {
  const deps = createDeps();
  let finishVerification!: () => void;
  deps.verify.mockImplementationOnce(
    () =>
      new Promise<undefined>(
        resolve => (finishVerification = () => resolve(undefined)),
      ),
  );
  const manager = createConnectionManager(deps);
  const pendingSwitch = manager.switchConnection(
    connected(candidate),
    new AbortController().signal,
  );
  const pendingDisconnect = manager.disconnect();

  await Promise.resolve();
  await Promise.resolve();
  finishVerification();
  await expect(pendingSwitch).rejects.toThrow('superseded');
  await expect(pendingDisconnect).resolves.toBeUndefined();

  expect(deps.write).not.toHaveBeenCalledWith(candidate);
  expect(deps.getStored()).toBeNull();
  expect(deps.disconnectSession).toHaveBeenCalledWith(existing);
  expect(deps.cleanupCandidate).toHaveBeenCalledWith(candidate);
});

test('does not resolve success when disconnect starts during candidate write', async () => {
  const deps = createDeps();
  let finishWrite!: () => void;
  deps.write.mockImplementation(async connection => {
    if (connection === candidate) {
      await new Promise<void>(resolve => {
        finishWrite = resolve;
      });
      deps.setStored(candidate);
      return;
    }
    deps.setStored(connection);
  });
  const manager = createConnectionManager(deps);
  const pendingSwitch = manager.switchConnection(
    connected(candidate),
    new AbortController().signal,
  );

  while (!finishWrite) await Promise.resolve();
  const pendingDisconnect = manager.disconnect();
  finishWrite();

  await expect(pendingSwitch).rejects.toThrow('superseded');
  await expect(pendingDisconnect).resolves.toBeUndefined();
  expect(deps.getStored()).toBeNull();
});

test('rolls back and rejects when cancellation arrives after candidate write', async () => {
  const deps = createDeps();
  const controller = new AbortController();
  let candidateWriteFinished!: () => void;
  const candidateWrite = new Promise<void>(resolve => {
    candidateWriteFinished = resolve;
  });
  deps.write.mockImplementation(async connection => {
    if (connection === candidate) {
      deps.setStored(candidate);
      candidateWriteFinished();
      return;
    }
    deps.setStored(connection);
  });
  const manager = createConnectionManager(deps);
  const pending = manager.switchConnection(
    connected(candidate),
    controller.signal,
  );

  await candidateWrite;
  controller.abort();

  await expect(pending).rejects.toThrow('cancelled');
  expect(deps.getStored()).toEqual(existing);
  expect(deps.cleanupCandidate).toHaveBeenCalledWith(candidate);
});

test('only the newest competing switch can become active', async () => {
  const deps = createDeps();
  let finishFirst!: () => void;
  deps.verify
    .mockImplementationOnce(
      () =>
        new Promise<undefined>(
          resolve => (finishFirst = () => resolve(undefined)),
        ),
    )
    .mockResolvedValueOnce(undefined);
  const manager = createConnectionManager(deps);
  const first = { ...candidate, id: 'candidate-a', credentialRef: 'secure-a' };
  const second = { ...candidate, id: 'candidate-b', credentialRef: 'secure-b' };
  const firstSwitch = manager.switchConnection(
    connected(first),
    new AbortController().signal,
  );
  const secondSwitch = manager.switchConnection(
    connected(second),
    new AbortController().signal,
  );

  await Promise.resolve();
  await Promise.resolve();
  finishFirst();
  await expect(firstSwitch).rejects.toThrow('superseded');
  await expect(secondSwitch).resolves.toEqual(connected(second));
  expect(deps.getStored()).toEqual(second);
  expect(deps.cleanupCandidate).toHaveBeenCalledWith(first);
});

test('never cleans a candidate that shares the active credential reference', async () => {
  const deps = createDeps();
  deps.verify.mockRejectedValueOnce(new Error('temporary failure'));
  const manager = createConnectionManager(deps);
  const sameCredential = {
    ...candidate,
    credentialRef: existing.credentialRef,
  };

  await expect(
    manager.switchConnection(
      connected(sameCredential),
      new AbortController().signal,
    ),
  ).rejects.toThrow('temporary failure');

  expect(deps.cleanupCandidate).not.toHaveBeenCalled();
  expect(deps.getStored()).toEqual(existing);
});
