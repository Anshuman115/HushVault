import { useSyncExternalStore } from 'react';
import { errorText } from '../domain/errorText';
import {
  LibraryChange,
  LibraryFolder,
  LibraryItem,
  listLibrary,
  onLibraryChanged,
} from './localLibrary';

export type LibraryState = {
  loaded: boolean;
  /** Why the last load failed; null after a load that worked. */
  error: string | null;
  /** The newest native version applied; older changes are ignored. */
  version: number;
  /** In library order: the order the items were added. */
  items: LibraryItem[];
  byId: ReadonlyMap<string, LibraryItem>;
  order: string[];
  folders: LibraryFolder[];
};

// The one copy of the library every screen reads. Native changes arrive as events and are applied to it, so a screen
// never asks native for the whole library; unchanged items, order and folders keep their identity.
let state: LibraryState = {
  loaded: false,
  error: null,
  version: 0,
  items: [],
  byId: new Map(),
  order: [],
  folders: [],
};
const listeners = new Set<() => void>();
// The changes that arrive while a load is in flight: the load may have read the library before them.
let buffer: LibraryChange[] | null = null;
let loading: Promise<void> | null = null;

function setState(next: LibraryState) {
  state = next;
  listeners.forEach(listener => listener());
}

function applyChange(current: LibraryState, change: LibraryChange) {
  if (change.version <= current.version) return current;
  const next = { ...current, version: change.version };
  if (change.items.length || change.removed.length) {
    const byId = new Map(current.byId);
    const added: string[] = [];
    change.removed.forEach(id => byId.delete(id));
    for (const item of change.items) {
      if (!byId.has(item.id)) added.push(item.id);
      byId.set(item.id, item);
    }
    next.byId = byId;
    next.items = [...byId.values()];
    if (change.removed.length || added.length) {
      const removed = new Set(change.removed);
      next.order = [...current.order.filter(id => !removed.has(id)), ...added];
    }
  }
  if (change.order) next.order = change.order;
  if (change.folders) next.folders = change.folders;
  return next;
}

onLibraryChanged(change => {
  if (buffer) buffer.push(change);
  else if (state.loaded) setState(applyChange(state, change));
});

async function read() {
  buffer = [];
  try {
    const library = await listLibrary();
    setState(
      buffer.reduce(applyChange, {
        loaded: true,
        error: null,
        version: library.version,
        items: library.items,
        byId: new Map(library.items.map(item => [item.id, item])),
        order: library.order,
        folders: library.folders,
      }),
    );
  } catch (error) {
    const failed = {
      ...state,
      error: errorText(error, 'The library could not be read.'),
    };
    // Changes that arrived during a failed reload still apply to what was already loaded.
    setState(state.loaded ? buffer.reduce(applyChange, failed) : failed);
  } finally {
    buffer = null;
  }
}

/** Reads the whole library from native, for when the vault unlocks and for a pull to refresh. Calls made while a load runs share it. */
export function loadLibrary() {
  loading ??= read().finally(() => {
    loading = null;
  });
  return loading;
}

/** The library now, for code that is not rendering. */
export function getLibrary() {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `select` must return a value that stays the same while what it reads is unchanged. */
export function useLibrary<T>(select: (library: LibraryState) => T) {
  return useSyncExternalStore(subscribe, () => select(state));
}

export const useLibraryLoaded = () => useLibrary(library => library.loaded);
export const useLibraryError = () => useLibrary(library => library.error);
export const useLibraryItems = () => useLibrary(library => library.items);
export const useLibraryById = () => useLibrary(library => library.byId);
export const useLibraryOrder = () => useLibrary(library => library.order);
export const useLibraryFolders = () => useLibrary(library => library.folders);
