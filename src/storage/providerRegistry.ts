import type { OAuthProviderId } from '../auth/oauth';
import type { S3PresetId } from '../domain/providerConfig';

export type ProviderId =
  | 'local'
  | 'encrypted-folder'
  | OAuthProviderId
  | 'webdav'
  | S3PresetId;

export type ProviderGroup = 'device' | 'consumer' | 'advanced';
export type ProviderAuthMode = 'none' | 'oauth' | 'webdav' | 's3';

export type ProviderDefinition = {
  id: ProviderId;
  label: string;
  group: ProviderGroup;
  description: string;
  authMode: ProviderAuthMode;
  mark: string;
};

export type S3Preset = {
  label: string;
  endpoint: string;
  region: string;
};

export const S3_PRESETS: Record<S3PresetId, S3Preset> = {
  'amazon-s3': {
    label: 'Amazon S3',
    endpoint: 'https://s3.amazonaws.com',
    region: 'us-east-1',
  },
  'cloudflare-r2': { label: 'Cloudflare R2', endpoint: '', region: 'auto' },
  'backblaze-b2': {
    label: 'Backblaze B2',
    endpoint: '',
    region: 'us-west-004',
  },
  wasabi: { label: 'Wasabi', endpoint: '', region: 'us-east-1' },
  'minio-custom': {
    label: 'MinIO or custom S3',
    endpoint: '',
    region: 'us-east-1',
  },
};

export const PROVIDER_DEFINITIONS: readonly ProviderDefinition[] = [
  {
    id: 'local',
    label: 'On device only',
    group: 'device',
    description: 'Keep every encrypted item on this device.',
    authMode: 'none',
    mark: 'local',
  },
  {
    id: 'encrypted-folder',
    label: 'Encrypted folder export',
    group: 'device',
    description: 'Keep an extra encrypted copy in private app storage.',
    authMode: 'none',
    mark: 'encrypted-folder',
  },
  {
    id: 'google-drive',
    label: 'Google Drive',
    group: 'consumer',
    description: 'Connect securely with your Google account.',
    authMode: 'oauth',
    mark: 'google-drive',
  },
  {
    id: 'dropbox',
    label: 'Dropbox',
    group: 'consumer',
    description: 'Back up to a private Dropbox app folder.',
    authMode: 'oauth',
    mark: 'dropbox',
  },
  {
    id: 'onedrive',
    label: 'OneDrive',
    group: 'consumer',
    description: 'Use your Microsoft account for encrypted backup.',
    authMode: 'oauth',
    mark: 'onedrive',
  },
  {
    id: 'box',
    label: 'Box',
    group: 'consumer',
    description: 'Keep an encrypted HushVault folder in Box.',
    authMode: 'oauth',
    mark: 'box',
  },
  {
    id: 'webdav',
    label: 'WebDAV',
    group: 'advanced',
    description: 'Connect a NAS or private WebDAV server.',
    authMode: 'webdav',
    mark: 'webdav',
  },
  ...(Object.entries(S3_PRESETS) as [S3PresetId, S3Preset][]).map(
    ([id, preset]) => ({
      id,
      label: preset.label,
      group: 'advanced' as const,
      description: 'Use an S3-compatible encrypted bucket.',
      authMode: 's3' as const,
      mark: id,
    }),
  ),
];

export function providerDefinition(id: ProviderId): ProviderDefinition {
  const definition = PROVIDER_DEFINITIONS.find(provider => provider.id === id);
  if (!definition) throw new Error(`Unknown storage provider: ${id}`);
  return definition;
}

export function providerLabel(id: ProviderId): string {
  return providerDefinition(id).label;
}
