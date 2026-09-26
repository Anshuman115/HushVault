import { Platform } from 'react-native';
import {
  buildAuthorizationUrl,
  createPkceRequest,
  exchangeOAuthCode,
  OAuthProviderId,
  OAuthTokens,
  parseOAuthCallback,
  PkceRequest,
} from './oauth';
import { getOAuthClient } from './oauthClients';
import { openOAuthUrl, waitForOAuthCallback } from '../platform/oauth';
import {
  BoxProviderConfig,
  DropboxProviderConfig,
  GoogleDriveProviderConfig,
  OneDriveProviderConfig,
  ProviderConfig,
} from '../domain/providerConfig';
import {
  loadProviderConfig,
  readPendingGoogleRevoke,
  clearPendingGoogleRevoke,
  readPendingGoogleRevokes,
  saveProviderConfigIfCurrent,
  writePendingGoogleRevoke,
  saveProviderConfig,
} from '../platform/providerConfig';
import {
  readConnection,
  removeCredential,
  stageCredential,
  writeConnection,
  writeConnectionIfCurrent,
} from '../providers/connectionStore';
import {
  createGoogleSession,
  getNativeGoogleSession,
  type NativeGoogleSession,
} from '../providers/googleSession';
import type {
  AccountSession,
  ConnectResult,
  Connection,
  PendingProviderRevoke,
} from '../providers/contracts';
import { resolveGoogleDriveFolder } from '../storage/connectors';

const BACKUP_FOLDER = 'HushVault';
let googleAuthGeneration = 0;
let googleAuthMutationQueue = Promise.resolve();

function serializeGoogleAuthMutation<T>(action: () => Promise<T>): Promise<T> {
  const next = googleAuthMutationQueue.then(action, action);
  googleAuthMutationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function saveGoogleConfigIfCurrent(
  expected: ProviderConfig,
  next: ProviderConfig,
): Promise<boolean> {
  if (typeof saveProviderConfigIfCurrent === 'function')
    return saveProviderConfigIfCurrent(expected, next);
  const current = await loadProviderConfig();
  if (JSON.stringify(current) !== JSON.stringify(expected)) return false;
  await saveProviderConfig(next);
  return true;
}

async function writeGoogleConnectionIfCurrent(
  expected: Connection | null,
  next: Connection | null,
): Promise<boolean> {
  if (typeof writeConnectionIfCurrent === 'function')
    return writeConnectionIfCurrent(expected, next);
  const current = await readConnection();
  if (JSON.stringify(current) !== JSON.stringify(expected)) return false;
  await writeConnection(next);
  return true;
}

class GoogleAuthOperationSupersededError extends Error {
  readonly code = 'superseded';
  readonly retryable = true;

  constructor() {
    super('Google authorization was superseded by a newer operation');
    this.name = 'GoogleAuthOperationSupersededError';
  }
}

function beginGoogleAuthOperation(): number {
  googleAuthGeneration += 1;
  return googleAuthGeneration;
}

function assertGoogleAuthOperationCurrent(generation: number): void {
  if (generation !== googleAuthGeneration)
    throw new GoogleAuthOperationSupersededError();
}

function isGoogleAuthOperationCurrent(generation: number): boolean {
  return generation === googleAuthGeneration;
}

export type OAuthConnectOptions = {
  getClient?: typeof getOAuthClient;
  openUrl?: typeof openOAuthUrl;
  waitForCallback?: typeof waitForOAuthCallback;
  fetchImpl?: typeof fetch;
  nativeGoogle?: NativeGoogleSession;
  googleSession?: AccountSession;
  signal?: AbortSignal;
};

export type OAuthConnectResult = ProviderConfig | { kind: 'cancelled' };

async function authorizedJson(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  init: RequestInit = {},
): Promise<Record<string, unknown>> {
  const response = await fetchImpl(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok)
    throw new Error(`Provider request failed (${response.status})`);
  return (await response.json()) as Record<string, unknown>;
}

async function accountLabel(
  providerId: OAuthProviderId,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string | undefined> {
  try {
    const endpoints: Record<OAuthProviderId, string> = {
      'google-drive': 'https://www.googleapis.com/oauth2/v3/userinfo',
      dropbox: 'https://api.dropboxapi.com/2/users/get_current_account',
      onedrive: 'https://graph.microsoft.com/v1.0/me',
      box: 'https://api.box.com/2.0/users/me',
    };
    const body = providerId === 'dropbox' ? JSON.stringify({}) : undefined;
    const payload = await authorizedJson(
      endpoints[providerId],
      accessToken,
      fetchImpl,
      {
        method: providerId === 'dropbox' ? 'POST' : 'GET',
        ...(body
          ? { body, headers: { 'Content-Type': 'application/json' } }
          : {}),
      },
    );
    const candidates = [
      payload.email,
      payload.mail,
      payload.login,
      payload.name,
    ];
    return candidates.find(value => typeof value === 'string') as
      | string
      | undefined;
  } catch {
    return undefined;
  }
}

async function connectNativeGoogle(
  options: OAuthConnectOptions,
  generation: number,
): Promise<OAuthConnectResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const session =
    options.googleSession ??
    createGoogleSession(options.nativeGoogle ?? getNativeGoogleSession());
  const previousConfig = await loadProviderConfig();
  const previousConnection = await readConnection();
  assertGoogleAuthOperationCurrent(generation);
  const result: ConnectResult = await session.connect(
    options.signal ?? new AbortController().signal,
  );
  assertGoogleAuthOperationCurrent(generation);
  if (result.kind === 'cancelled') return result;
  const access = await session.acquire(result.connection, true);
  assertGoogleAuthOperationCurrent(generation);
  const persistedDestinationId =
    previousConnection?.provider === 'google-drive' &&
    previousConnection.accountId === result.connection.accountId &&
    previousConnection.destinationId !== 'pending'
      ? previousConnection.destinationId
      : undefined;
  const folder = await resolveGoogleDriveFolder(access.token, {
    fetchImpl,
    persistedDestinationId,
  });
  assertGoogleAuthOperationCurrent(generation);
  const config: ProviderConfig = {
    type: 'google-drive',
    googleDrive: {
      folderId: folder,
      accountId: result.connection.accountId,
      accountName: result.connection.accountName,
      connectionId: result.connection.id,
      accessToken: access.token,
      ...(access.expiresAt === undefined
        ? {}
        : { expiresAt: access.expiresAt }),
      accountLabel: result.connection.accountLabel,
    },
  };
  const connection = { ...result.connection, destinationId: folder };
  await stageCredential(connection.credentialRef, config);
  assertGoogleAuthOperationCurrent(generation);
  await serializeGoogleAuthMutation(async () => {
    try {
      assertGoogleAuthOperationCurrent(generation);
      const configSaved = await saveGoogleConfigIfCurrent(
        previousConfig,
        config,
      );
      if (!configSaved) throw new GoogleAuthOperationSupersededError();
      assertGoogleAuthOperationCurrent(generation);
      const connectionSaved = await writeGoogleConnectionIfCurrent(
        previousConnection,
        connection,
      );
      if (!connectionSaved) throw new GoogleAuthOperationSupersededError();
      assertGoogleAuthOperationCurrent(generation);
      const persistedConfig = await loadProviderConfig();
      const persistedConnection = await readConnection();
      assertGoogleAuthOperationCurrent(generation);
      if (
        JSON.stringify(persistedConfig) !== JSON.stringify(config) ||
        JSON.stringify(persistedConnection) !== JSON.stringify(connection)
      )
        throw new Error('Google connection was not durably activated');
    } catch (error) {
      if (isGoogleAuthOperationCurrent(generation))
        await saveProviderConfig(previousConfig).catch(() => undefined);
      if (isGoogleAuthOperationCurrent(generation))
        await writeConnection(previousConnection).catch(() => undefined);
      await removeCredential(connection.credentialRef).catch(() => undefined);
      throw error;
    }
    if (
      previousConnection &&
      previousConnection.credentialRef !== connection.credentialRef
    )
      await removeCredential(previousConnection.credentialRef).catch(
        () => undefined,
      );
  });
  return config;
}

async function ensureDropboxFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const response = await fetchImpl(
    'https://api.dropboxapi.com/2/files/create_folder_v2',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ path: `/${BACKUP_FOLDER}`, autorename: false }),
    },
  );
  if (!response.ok && response.status !== 409)
    throw new Error('Dropbox could not create the HushVault folder');
  return `/${BACKUP_FOLDER}`;
}

async function ensureOneDriveFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const response = await fetchImpl(
    'https://graph.microsoft.com/v1.0/me/drive/root/children',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: BACKUP_FOLDER,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'fail',
      }),
    },
  );
  if (!response.ok && response.status !== 409)
    throw new Error('OneDrive could not create the HushVault folder');
  return BACKUP_FOLDER;
}

async function ensureBoxFolder(
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const listing = await authorizedJson(
    'https://api.box.com/2.0/folders/0/items?fields=id,name,type',
    accessToken,
    fetchImpl,
  );
  const existing = Array.isArray(listing.entries)
    ? listing.entries.find(
        value =>
          value &&
          typeof value === 'object' &&
          value.name === BACKUP_FOLDER &&
          value.type === 'folder',
      )
    : undefined;
  if (
    existing &&
    typeof existing === 'object' &&
    typeof existing.id === 'string'
  )
    return existing.id;
  const created = await authorizedJson(
    'https://api.box.com/2.0/folders',
    accessToken,
    fetchImpl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: BACKUP_FOLDER, parent: { id: '0' } }),
    },
  );
  if (typeof created.id !== 'string')
    throw new Error('Box did not return a backup folder');
  return created.id;
}

function configForTokens(
  providerId: OAuthProviderId,
  tokens: OAuthTokens & { accountLabel?: string },
  folder: string,
): ProviderConfig {
  if (providerId === 'google-drive') {
    const googleDrive: GoogleDriveProviderConfig = {
      folderId: folder,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      accountLabel: tokens.accountLabel,
    };
    return { type: 'google-drive', googleDrive };
  }
  if (providerId === 'dropbox') {
    const dropbox: DropboxProviderConfig = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      accountLabel: tokens.accountLabel,
      rootPath: folder,
    };
    return { type: 'dropbox', dropbox };
  }
  if (providerId === 'onedrive') {
    const onedrive: OneDriveProviderConfig = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      accountLabel: tokens.accountLabel,
      rootPath: folder,
    };
    return { type: 'onedrive', onedrive };
  }
  const box: BoxProviderConfig = {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: tokens.expiresAt,
    accountLabel: tokens.accountLabel,
    folderId: folder,
  };
  return { type: 'box', box };
}

export async function connectOAuthProvider(
  providerId: OAuthProviderId,
  options: OAuthConnectOptions = {},
): Promise<OAuthConnectResult> {
  const googleGeneration =
    providerId === 'google-drive' ? beginGoogleAuthOperation() : undefined;
  if (
    providerId === 'google-drive' &&
    (Platform.OS === 'android' ||
      options.nativeGoogle !== undefined ||
      options.googleSession !== undefined)
  )
    return connectNativeGoogle(options, googleGeneration!);
  const getClient = options.getClient ?? getOAuthClient;
  const openUrl = options.openUrl ?? openOAuthUrl;
  const waitForCallback = options.waitForCallback ?? waitForOAuthCallback;
  const fetchImpl = options.fetchImpl ?? fetch;
  const client = getClient(providerId);
  const request: PkceRequest = await createPkceRequest();
  const callbackPromise = waitForCallback();
  await openUrl(buildAuthorizationUrl(client, request));
  const callback = parseOAuthCallback(await callbackPromise, request.state);
  const tokens = await exchangeOAuthCode(
    client,
    request,
    callback.code,
    fetchImpl,
  );
  const label = await accountLabel(providerId, tokens.accessToken, fetchImpl);
  const labeledTokens = { ...tokens, accountLabel: label };
  let folder: string;
  if (providerId === 'google-drive')
    folder = await resolveGoogleDriveFolder(tokens.accessToken, { fetchImpl });
  else if (providerId === 'dropbox')
    folder = await ensureDropboxFolder(tokens.accessToken, fetchImpl);
  else if (providerId === 'onedrive')
    folder = await ensureOneDriveFolder(tokens.accessToken, fetchImpl);
  else folder = await ensureBoxFolder(tokens.accessToken, fetchImpl);
  const config = configForTokens(providerId, labeledTokens, folder);
  if (googleGeneration !== undefined)
    assertGoogleAuthOperationCurrent(googleGeneration);
  await saveProviderConfig(config);
  return config;
}

export type OAuthDisconnectOptions = {
  nativeGoogle?: NativeGoogleSession;
  googleSession?: AccountSession;
};

export class GoogleRevokePendingError extends Error {
  readonly code = 'revoke-pending';
  readonly retryable = true;
  readonly remoteError: unknown;
  readonly cleanupError?: unknown;

  constructor(remoteError: unknown, cleanupError?: unknown) {
    const detail =
      remoteError instanceof Error ? `: ${remoteError.message}` : '';
    super(
      `Google Drive was disconnected locally, but remote revoke failed and should be retried${detail}`,
    );
    this.name = 'GoogleRevokePendingError';
    this.remoteError = remoteError;
    this.cleanupError = cleanupError;
  }
}

export class GoogleRevokeLinkageError extends Error {
  readonly code = 'account-mismatch';
  readonly recoveryNeeded = true;
  readonly retryable = false;

  constructor() {
    super(
      'Google Drive account linkage could not be verified. It was disconnected locally without revoking remote access. Reconnect Google Drive to recover.',
    );
    this.name = 'GoogleRevokeLinkageError';
  }
}

function googleLinkageMatches(
  config: Extract<ProviderConfig, { type: 'google-drive' }>,
  connection: Connection | null,
): connection is Connection & { accountName: string } {
  const linkage = config.googleDrive;
  return Boolean(
    connection &&
      connection.provider === 'google-drive' &&
      typeof linkage.accountId === 'string' &&
      linkage.accountId.length > 0 &&
      typeof linkage.accountName === 'string' &&
      linkage.accountName.length > 0 &&
      typeof linkage.connectionId === 'string' &&
      linkage.connectionId.length > 0 &&
      linkage.accountId === connection.accountId &&
      linkage.accountName === connection.accountName &&
      linkage.connectionId === connection.id &&
      linkage.folderId === connection.destinationId &&
      connection.destinationId !== 'pending',
  );
}

function pendingRevokeConnection(record: PendingProviderRevoke): Connection & {
  accountName: string;
} {
  return {
    version: 2,
    id: record.connectionId ?? 'pending-google-revoke',
    provider: 'google-drive',
    accountId: record.accountId,
    accountName: record.accountName,
    accountLabel: record.accountName,
    credentialRef: record.credentialRef ?? 'pending-google-revoke',
    destinationId: record.destinationId ?? 'pending',
  };
}

function pendingRevokeForConnection(
  connection: Connection,
): PendingProviderRevoke & {
  connectionId: string;
  credentialRef: string;
  destinationId: string;
} {
  if (!connection.accountName) throw new GoogleRevokeLinkageError();
  return {
    provider: 'google-drive',
    accountId: connection.accountId,
    accountName: connection.accountName,
    connectionId: connection.id,
    credentialRef: connection.credentialRef,
    destinationId: connection.destinationId,
  };
}

function pendingRevokeMatchesConnection(
  record: PendingProviderRevoke,
  connection: Connection,
): boolean {
  return (
    record.accountId === connection.accountId &&
    record.accountName === connection.accountName &&
    (record.connectionId === undefined ||
      record.connectionId === connection.id) &&
    (record.credentialRef === undefined ||
      record.credentialRef === connection.credentialRef) &&
    (record.destinationId === undefined ||
      record.destinationId === connection.destinationId)
  );
}

async function googleStateMatchesSnapshot(
  generation: number,
  config: ProviderConfig,
  connection: Connection | null,
): Promise<boolean> {
  if (!isGoogleAuthOperationCurrent(generation)) return false;
  const [latestConfig, latestConnection] = await Promise.all([
    loadProviderConfig(),
    readConnection(),
  ]);
  return (
    isGoogleAuthOperationCurrent(generation) &&
    JSON.stringify(latestConfig) === JSON.stringify(config) &&
    JSON.stringify(latestConnection) === JSON.stringify(connection)
  );
}

async function readPendingGoogleRevokeRecords(): Promise<
  PendingProviderRevoke[]
> {
  if (typeof readPendingGoogleRevokes === 'function')
    return readPendingGoogleRevokes();
  const record = await readPendingGoogleRevoke();
  return record ? [record] : [];
}

async function clearGoogleLocalState(
  generation: number,
  config: ProviderConfig,
  connection: Connection | null,
): Promise<{ stale: boolean; errors: unknown[] }> {
  return serializeGoogleAuthMutation(async () => {
    if (!(await googleStateMatchesSnapshot(generation, config, connection)))
      return { stale: true, errors: [] };

    const errors: unknown[] = [];
    if (connection)
      await removeCredential(connection.credentialRef).catch(error =>
        errors.push(error),
      );
    const connectionCleared = await writeGoogleConnectionIfCurrent(
      connection,
      null,
    ).catch(error => {
      errors.push(error);
      return false;
    });
    if (!connectionCleared) return { stale: true, errors };
    const configCleared = await saveGoogleConfigIfCurrent(config, {
      type: 'none',
    });
    if (!configCleared)
      return {
        stale: true,
        errors: [
          ...errors,
          new Error('Google provider changed while disconnecting'),
        ],
      };
    return { stale: false, errors };
  });
}

function sessionForGoogle(options: OAuthDisconnectOptions): AccountSession {
  return (
    options.googleSession ??
    createGoogleSession(options.nativeGoogle ?? getNativeGoogleSession())
  );
}

async function retryPendingGoogleRevokeForGeneration(
  generation: number,
  options: OAuthDisconnectOptions,
): Promise<boolean> {
  const pendingRecords = await readPendingGoogleRevokeRecords();
  if (pendingRecords.length === 0) return false;
  const currentConfig = await loadProviderConfig();
  const currentConnection = await readConnection();
  let retried = false;
  for (const pending of pendingRecords) {
    if (
      currentConnection &&
      (!pendingRevokeMatchesConnection(pending, currentConnection) ||
        currentConfig.type !== 'google-drive' ||
        !googleLinkageMatches(currentConfig, currentConnection))
    )
      continue;
    assertGoogleAuthOperationCurrent(generation);
    try {
      await sessionForGoogle(options).disconnect(
        pendingRevokeConnection(pending),
      );
    } catch (error) {
      if (error instanceof GoogleAuthOperationSupersededError) throw error;
      throw new GoogleRevokePendingError(error);
    }
    await clearPendingGoogleRevoke(pending);
    retried = true;
  }
  return retried;
}

export async function retryPendingGoogleRevoke(
  options: OAuthDisconnectOptions = {},
): Promise<boolean> {
  return retryPendingGoogleRevokeForGeneration(
    beginGoogleAuthOperation(),
    options,
  );
}

export function getPendingGoogleRevoke(): Promise<PendingProviderRevoke | null> {
  return readPendingGoogleRevoke();
}

export async function disconnectProvider(
  options: OAuthDisconnectOptions = {},
): Promise<void> {
  const generation = beginGoogleAuthOperation();
  const current = await loadProviderConfig();
  if (current.type === 'google-drive') {
    const connection = await readConnection();
    let revokeError: unknown;
    let linkageError: GoogleRevokeLinkageError | undefined;
    let revokeSucceeded = false;
    if (
      Platform.OS === 'android' ||
      options.nativeGoogle !== undefined ||
      options.googleSession !== undefined
    ) {
      if (!googleLinkageMatches(current, connection))
        linkageError = new GoogleRevokeLinkageError();
      else
        try {
          await sessionForGoogle(options).disconnect(connection);
          revokeSucceeded = true;
        } catch (error) {
          revokeError = error;
        }
    }

    const cleanupErrors: unknown[] = [];
    const pendingRecord =
      connection && googleLinkageMatches(current, connection)
        ? pendingRevokeForConnection(connection)
        : undefined;
    if (revokeError && pendingRecord) {
      try {
        await writePendingGoogleRevoke(pendingRecord);
      } catch (error) {
        throw new GoogleRevokePendingError(revokeError, error);
      }
      if (!(await googleStateMatchesSnapshot(generation, current, connection)))
        throw new GoogleRevokePendingError(revokeError);
    }
    if (revokeSucceeded) {
      if (pendingRecord)
        await clearPendingGoogleRevoke(pendingRecord).catch(error =>
          cleanupErrors.push(error),
        );
      if (!(await googleStateMatchesSnapshot(generation, current, connection)))
        return;
    }
    const cleanup = await clearGoogleLocalState(
      generation,
      current,
      connection,
    );
    cleanupErrors.push(...cleanup.errors);
    if (cleanup.stale) return;
    if (linkageError) throw linkageError;
    if (revokeError)
      throw new GoogleRevokePendingError(revokeError, cleanupErrors[0]);
    if (cleanupErrors[0]) throw cleanupErrors[0];
    return;
  }
  if (
    current.type === 'none' &&
    (await retryPendingGoogleRevokeForGeneration(generation, options))
  )
    return;
  await saveProviderConfig({ type: 'none' });
}
