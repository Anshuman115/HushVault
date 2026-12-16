import {
  FolderConnectionError,
  connectFolder,
  configureFolderBackground,
  createFolderStore,
  type NativeFolderBackup,
} from '../src/providers/folderStore';

function nativeDouble(): NativeFolderBackup & {
  accepted: Set<string>;
} {
  const accepted = new Set<string>();
  return {
    accepted,
    chooseTree: jest.fn(async () => ({
      uri: 'content://tree/backup',
      label: 'Backup',
    })),
    persistGrant: jest.fn(async () => undefined),
    write: jest.fn(async (_treeUri, key) => {
      accepted.add(key);
    }),
    read: jest.fn(async () => undefined),
    list: jest.fn(async () => ({ keys: [], cursor: undefined })),
    remove: jest.fn(async (_treeUri, key) => {
      accepted.delete(key);
    }),
  };
}

test('picker cancellation returns cancelled without persisting a grant', async () => {
  const native = nativeDouble();
  native.chooseTree = jest.fn(async () => null);

  await expect(
    connectFolder(native, new AbortController().signal),
  ).resolves.toEqual({ kind: 'cancelled' });
  expect(native.persistGrant).not.toHaveBeenCalled();
});

test('a revoked SAF grant is reported as consent-required', async () => {
  const native = nativeDouble();
  native.persistGrant = jest.fn(async () => {
    throw Object.assign(new Error('permission revoked'), {
      code: 'E_PERMISSION_DENIED',
    });
  });

  await expect(
    connectFolder(native, new AbortController().signal),
  ).rejects.toMatchObject({
    code: 'consent-required',
  });
  expect(native.persistGrant).toHaveBeenCalledWith('content://tree/backup');
});

test('folder store rejects unsafe relative keys before crossing the native boundary', async () => {
  const native = nativeDouble();
  const store = createFolderStore('content://tree/backup', native);

  await expect(
    store.put(
      '../escape',
      { uri: 'file:///ciphertext', length: 10 },
      new AbortController().signal,
    ),
  ).rejects.toThrow('Unsafe folder key');
  expect(native.write).not.toHaveBeenCalled();
});

test('an interrupted write is removed and is not accepted', async () => {
  const native = nativeDouble();
  const controller = new AbortController();
  native.write = jest.fn(async (_treeUri, key) => {
    native.accepted.add(key);
    controller.abort();
  });
  const store = createFolderStore('content://tree/backup', native);

  await expect(
    store.put(
      'snapshot.json',
      { uri: 'file:///ciphertext', length: 10 },
      controller.signal,
    ),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(native.remove).toHaveBeenCalledWith(
    'content://tree/backup',
    'snapshot.json',
  );
  expect(native.accepted).not.toContain('snapshot.json');
});

test('native consent errors retain a typed folder error', async () => {
  const native = nativeDouble();
  native.persistGrant = jest.fn(async () => {
    throw new FolderConnectionError('consent-required');
  });

  await expect(
    connectFolder(native, new AbortController().signal),
  ).rejects.toBeInstanceOf(FolderConnectionError);
});

test('folder setup persists the background destination through the native bridge', async () => {
  const configureBackground = jest.fn(async () => undefined);

  await configureFolderBackground(
    'connection-opaque-1',
    '/data/user/0/com.hushvault/files/HushVaultExport',
    { configureBackground },
  );

  expect(configureBackground).toHaveBeenCalledWith(
    'connection-opaque-1',
    '/data/user/0/com.hushvault/files/HushVaultExport',
  );
});
