import { NativeModules, Platform } from 'react-native';
import type {
  BackupStore,
  BlobSource,
  Connection,
  ConnectResult,
} from './contracts';

export type FolderSelection = { uri: string; label: string };

export type NativeFolderBackup = {
  chooseTree(): Promise<FolderSelection | null>;
  persistGrant(treeUri: string): Promise<void>;
  write(
    treeUri: string,
    key: string,
    sourceUri: string,
    length: number,
  ): Promise<void>;
  read(treeUri: string, key: string, targetUri: string): Promise<void>;
  list(
    treeUri: string,
    prefix: string,
    cursor?: string,
  ): Promise<{ keys: string[]; cursor?: string }>;
  remove(treeUri: string, key: string): Promise<void>;
};

export type NativeFolderBackground = {
  configureBackground(connectionId: string, directory: string): Promise<void>;
};

export class FolderConnectionError extends Error {
  readonly code:
    | 'cancelled'
    | 'consent-required'
    | 'configuration'
    | 'unsupported';

  constructor(
    code: FolderConnectionError['code'],
    message = `Folder backup failed: ${code}`,
  ) {
    super(message);
    this.name = 'FolderConnectionError';
    this.code = code;
  }
}

function hasCode(value: unknown): value is { code?: unknown } {
  return Boolean(value && typeof value === 'object');
}

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'name' in error &&
      (error as { name?: unknown }).name === 'AbortError',
  );
}

function abortError(): FolderConnectionError {
  const error = new FolderConnectionError(
    'cancelled',
    'Folder backup was cancelled',
  );
  error.name = 'AbortError';
  return error;
}

function normalizeFolderError(error: unknown): unknown {
  if (error instanceof FolderConnectionError) return error;
  if (isAbortError(error)) return abortError();

  const code = hasCode(error) ? error.code : undefined;
  if (
    code === 'consent-required' ||
    code === 'E_PERMISSION_DENIED' ||
    code === 'permission-denied' ||
    code === 'security'
  )
    return new FolderConnectionError(
      'consent-required',
      'Folder access has been revoked. Choose the folder again.',
    );
  if (code === 'unsupported') return new FolderConnectionError('unsupported');
  if (code === 'cancelled') return abortError();

  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (
      message.includes('permission') ||
      message.includes('revoked') ||
      message.includes('security')
    )
      return new FolderConnectionError(
        'consent-required',
        'Folder access has been revoked. Choose the folder again.',
      );
  }
  return error;
}

function isSafeRelativeKey(key: string, allowEmpty = false): boolean {
  if (typeof key !== 'string' || (!allowEmpty && key.length === 0))
    return false;
  if (
    key.startsWith('/') ||
    key.endsWith('/') ||
    key.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(key)
  )
    return false;
  return key
    .split('/')
    .every(part => part.length > 0 && part !== '.' && part !== '..');
}

function checkedKey(key: string, allowEmpty = false): string {
  if (!isSafeRelativeKey(key, allowEmpty))
    throw new FolderConnectionError('configuration', 'Unsafe folder key');
  return key;
}

function connectionForFolder(selection: FolderSelection): Connection {
  if (!selection.uri || !selection.label)
    throw new FolderConnectionError(
      'configuration',
      'Folder selection is invalid',
    );
  const suffix = encodeURIComponent(selection.uri);
  return {
    version: 2,
    id: `folder-${suffix}`,
    provider: 'folder',
    accountId: 'folder',
    accountLabel: selection.label,
    credentialRef: `folder-${suffix}`,
    destinationId: selection.uri,
  };
}

export async function connectFolder(
  native: NativeFolderBackup,
  signal: AbortSignal,
): Promise<ConnectResult> {
  if (signal.aborted) return { kind: 'cancelled' };

  let aborted = false;
  const onAbort = () => {
    aborted = true;
  };
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    const selection = await native.chooseTree().catch(error => {
      throw normalizeFolderError(error);
    });
    if (aborted || signal.aborted || !selection) return { kind: 'cancelled' };

    await native.persistGrant(selection.uri).catch(error => {
      throw normalizeFolderError(error);
    });
    if (aborted || signal.aborted) return { kind: 'cancelled' };

    return { kind: 'connected', connection: connectionForFolder(selection) };
  } catch (error) {
    const normalized = normalizeFolderError(error);
    if (
      aborted ||
      signal.aborted ||
      (normalized instanceof FolderConnectionError &&
        normalized.code === 'cancelled')
    )
      return { kind: 'cancelled' };
    throw normalized;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

export function getNativeFolderBackup(): NativeFolderBackup {
  if (Platform.OS !== 'android' || !NativeModules.FolderBackup)
    throw new FolderConnectionError(
      'unsupported',
      'Folder backup is not supported on this device.',
    );
  return NativeModules.FolderBackup as NativeFolderBackup;
}

export async function configureFolderBackground(
  connectionId: string,
  directory: string,
  injectedNative?: NativeFolderBackground,
): Promise<void> {
  if (!connectionId || !directory)
    throw new FolderConnectionError(
      'configuration',
      'Folder background configuration is invalid',
    );

  const native =
    injectedNative ??
    (Platform.OS === 'android'
      ? (NativeModules.FolderBackup as Partial<NativeFolderBackground>)
      : undefined);
  if (!native || typeof native.configureBackground !== 'function') {
    if (Platform.OS !== 'android') return;
    throw new FolderConnectionError(
      'unsupported',
      'Background folder backup is not supported on this device.',
    );
  }
  try {
    await native.configureBackground(connectionId, directory);
  } catch (error) {
    throw normalizeFolderError(error);
  }
}

export function createFolderStore(
  treeUri: string,
  injectedNative?: NativeFolderBackup,
): BackupStore {
  if (!treeUri || !treeUri.startsWith('content://'))
    throw new FolderConnectionError('configuration', 'Folder URI is invalid');
  const native = injectedNative ?? getNativeFolderBackup();

  return {
    async put(
      key: string,
      source: BlobSource,
      signal: AbortSignal,
    ): Promise<void> {
      checkedKey(key);
      if (signal.aborted) throw abortError();
      try {
        await native.write(treeUri, key, source.uri, source.length);
        if (signal.aborted) {
          await native.remove(treeUri, key).catch(() => undefined);
          throw abortError();
        }
      } catch (error) {
        if (signal.aborted) {
          await native.remove(treeUri, key).catch(() => undefined);
          throw abortError();
        }
        throw normalizeFolderError(error);
      }
    },

    async get(
      key: string,
      targetUri: string,
      signal: AbortSignal,
    ): Promise<void> {
      checkedKey(key);
      if (signal.aborted) throw abortError();
      try {
        await native.read(treeUri, key, targetUri);
      } catch (error) {
        throw normalizeFolderError(error);
      }
      if (signal.aborted) throw abortError();
    },

    async list(
      prefix: string,
      cursor?: string,
    ): Promise<{ keys: string[]; cursor?: string }> {
      checkedKey(prefix, true);
      try {
        return await native.list(treeUri, prefix, cursor);
      } catch (error) {
        throw normalizeFolderError(error);
      }
    },

    async remove(key: string): Promise<void> {
      checkedKey(key);
      try {
        await native.remove(treeUri, key);
      } catch (error) {
        throw normalizeFolderError(error);
      }
    },
  };
}
