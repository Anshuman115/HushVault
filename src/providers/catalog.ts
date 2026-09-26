import type { ProviderId } from './contracts';

export type ProviderCatalogEntry = {
  id: ProviderId;
  label: string;
  section: 'accounts' | 'servers' | 'advanced' | 'folder';
  available: boolean;
  unavailableReason?: string;
};

export const PROVIDER_CATALOG: readonly ProviderCatalogEntry[] = [
  {
    id: 'google-drive',
    label: 'Google Drive',
    section: 'accounts',
    available: true,
  },
  {
    id: 'dropbox',
    label: 'Dropbox',
    section: 'accounts',
    available: false,
    unavailableReason: 'Native sign-in needs a configured Dropbox app key.',
  },
  {
    id: 'onedrive',
    label: 'OneDrive',
    section: 'accounts',
    available: false,
    unavailableReason: 'Native sign-in needs a configured Microsoft client ID.',
  },
  {
    id: 'box',
    label: 'Box',
    section: 'accounts',
    available: false,
    unavailableReason: 'Requires the HushVault broker deployment.',
  },
  {
    id: 'nextcloud',
    label: 'Nextcloud',
    section: 'servers',
    available: false,
    unavailableReason: 'Guided login is ready for integration.',
  },
  { id: 'webdav', label: 'WebDAV', section: 'servers', available: true },
  {
    id: 'hetzner',
    label: 'Hetzner Storage',
    section: 'servers',
    available: false,
    unavailableReason: 'Server credentials are not configured yet.',
  },
  { id: 'amazon-s3', label: 'Amazon S3', section: 'advanced', available: true },
  {
    id: 'cloudflare-r2',
    label: 'Cloudflare R2',
    section: 'advanced',
    available: true,
  },
  {
    id: 'backblaze-b2',
    label: 'Backblaze B2',
    section: 'advanced',
    available: true,
  },
  { id: 'wasabi', label: 'Wasabi', section: 'advanced', available: true },
  {
    id: 'minio-custom',
    label: 'MinIO or custom S3',
    section: 'advanced',
    available: true,
  },
  {
    id: 'folder',
    label: 'Choose a device folder',
    section: 'folder',
    available: true,
  },
];

export function providerCatalogEntry(id: ProviderId): ProviderCatalogEntry {
  const entry = PROVIDER_CATALOG.find(value => value.id === id);
  if (!entry) throw new Error(`Unknown provider: ${id}`);
  return entry;
}
