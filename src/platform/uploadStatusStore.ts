import { useSyncExternalStore } from 'react';
import type { UploadStatus } from './cloudVault';

type State = {
  /** The last status read from native; null before the first read. */
  status: UploadStatus | null;
  runIds: ReadonlySet<string>;
  sentIds: ReadonlySet<string>;
};

const noIds: ReadonlySet<string> = new Set();

// The one copy of the upload status every screen reads. Selectors return primitives, so a poll tick re-renders only
// the components whose own value changed.
let state: State = { status: null, runIds: noIds, sentIds: noIds };
const listeners = new Set<() => void>();

function sameIds(ids: ReadonlySet<string>, list: string[]) {
  return ids.size === list.length && list.every(id => ids.has(id));
}

/** Stores a status read from native. */
export function setUploadStatus(status: UploadStatus) {
  const running = status.running;
  const runIds =
    running && !sameIds(state.runIds, status.runIds)
      ? new Set(status.runIds)
      : running
      ? state.runIds
      : noIds;
  state = {
    status,
    runIds,
    sentIds: running ? new Set(status.sentIds) : noIds,
  };
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `select` must return a value that stays the same while what it reads is unchanged. */
export function useUploadStatus<T>(select: (current: State) => T) {
  return useSyncExternalStore(subscribe, () => select(state));
}

/** A running upload's mark for one item, or null when the item is not in it. 'sent' items show their resting mark. */
export function useUploadMark(id: string) {
  return useUploadStatus(({ status, runIds, sentIds }) => {
    if (!runIds.has(id)) return null;
    if (sentIds.has(id)) return 'sent';
    return status!.currentIds.includes(id) ? 'uploading' : 'waiting';
  });
}

/** The percent of an item being uploaded, or null for any other item. */
export function useUploadPercent(id: string) {
  return useUploadStatus(({ status }) => {
    const progress = status?.running ? status.itemProgress[id] : undefined;
    return progress && progress.total > 0
      ? Math.floor((progress.sent * 100) / progress.total)
      : null;
  });
}
