import { NativeModules, Platform } from 'react-native';
import type {
  BackupJobStatus,
  NativeBackupQueueFacade,
  PreparedBatch,
} from '../backup/contracts';
import { prepareBatch } from '../backup/prepareBatch';

export type NativeBackupQueueModule = NativeBackupQueueFacade;

function nativeQueueUnavailable(): Error {
  return new Error('Background backup queue is not supported on this device');
}

/** Returns the Android queue bridge after checking its required method surface. */
export function getNativeBackupQueue(): NativeBackupQueueFacade {
  if (Platform.OS !== 'android') throw nativeQueueUnavailable();

  const candidate = NativeModules.BackupQueue as
    | Partial<NativeBackupQueueModule>
    | undefined;
  if (
    !candidate ||
    typeof candidate.enqueue !== 'function' ||
    typeof candidate.cancel !== 'function' ||
    typeof candidate.status !== 'function'
  ) {
    throw nativeQueueUnavailable();
  }

  return {
    enqueue: (batch: PreparedBatch) => candidate.enqueue!(safePayload(batch)),
    cancel: (connectionId: string) => candidate.cancel!(connectionId),
    status: async (): Promise<BackupJobStatus[]> => candidate.status!(),
  };
}

function safePayload(batch: PreparedBatch): PreparedBatch {
  return prepareBatch(batch);
}

export function serializeBackupJob(batch: PreparedBatch): string {
  const payload = safePayload(batch);
  return JSON.stringify(payload);
}

export function createBackupQueue(
  nativeQueue: NativeBackupQueueFacade,
): NativeBackupQueueFacade {
  const enqueuedById = new Map<string, string>();
  const inFlightById = new Map<string, Promise<void>>();

  return {
    async enqueue(batch: PreparedBatch): Promise<void> {
      const payload = safePayload(batch);
      if (enqueuedById.has(payload.id)) return;
      const inFlight = inFlightById.get(payload.id);
      if (inFlight) return inFlight;

      const operation = nativeQueue
        .enqueue(payload)
        .then(() => {
          enqueuedById.set(payload.id, payload.connectionId);
        })
        .finally(() => {
          inFlightById.delete(payload.id);
        });
      inFlightById.set(payload.id, operation);
      return operation;
    },

    async cancel(connectionId: string): Promise<void> {
      await nativeQueue.cancel(connectionId);
      for (const [id, queuedConnectionId] of enqueuedById) {
        if (queuedConnectionId === connectionId) enqueuedById.delete(id);
      }
    },

    async status(): Promise<BackupJobStatus[]> {
      return nativeQueue.status();
    },
  };
}
