import type { ConnectResult, ProviderId } from './contracts';
import { validateStorageUrl } from './nextcloudLogin';

export type ManualConnectionInput =
  | {
      provider: 'webdav' | 'hetzner';
      endpoint: string;
      username: string;
      appPassword: string;
      folder: string;
    }
  | {
      provider: 'nextcloud';
      server: string;
      username?: string;
      appPassword?: string;
      folder?: string;
    };

type ManualSetupOptions = {
  stageCredential?: (ref: string, value: unknown) => Promise<void>;
};

function providerId(input: ManualConnectionInput): ProviderId {
  return input.provider;
}

export async function connectManual(
  input: ManualConnectionInput,
  signal: AbortSignal,
  options: ManualSetupOptions = {},
): Promise<ConnectResult> {
  if (signal.aborted) return { kind: 'cancelled' };
  const url = validateStorageUrl(
    input.provider === 'nextcloud' ? input.server : input.endpoint,
  );
  const username = input.username ?? '';
  const appPassword = input.appPassword ?? '';
  const folder = input.folder ?? '';
  if (!username || !appPassword || !folder) throw new Error('configuration');
  if (folder.split('/').some(part => !part || part === '.' || part === '..'))
    throw new Error('configuration');
  const credentialRef = `manual-${providerId(input)}-${Math.random()
    .toString(36)
    .slice(2)}`;
  if (!options.stageCredential) throw new Error('configuration');
  await options.stageCredential(credentialRef, {
    provider: input.provider,
    endpoint: url.toString(),
    username,
    appPassword,
  });
  return {
    kind: 'connected',
    connection: {
      version: 2,
      id: credentialRef,
      provider: input.provider,
      accountId: `${input.provider}:${username}`,
      accountLabel: username,
      credentialRef,
      destinationId: folder,
    },
  };
}
