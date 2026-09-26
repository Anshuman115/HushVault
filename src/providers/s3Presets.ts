import type { S3PresetId } from '../domain/providerConfig';

export type S3Preset = {
  label: string;
  /** Empty means the provider requires an account or region-specific URL. */
  endpoint: string;
  region: string;
};

export const S3_PRESET_IDS: readonly S3PresetId[] = [
  'amazon-s3',
  'cloudflare-r2',
  'backblaze-b2',
  'wasabi',
  'minio-custom',
];

export const S3_PRESETS: Readonly<Record<S3PresetId, S3Preset>> = {
  'amazon-s3': {
    label: 'Amazon S3',
    endpoint: 'https://s3.amazonaws.com',
    region: 'us-east-1',
  },
  'cloudflare-r2': {
    label: 'Cloudflare R2',
    endpoint: '',
    region: 'auto',
  },
  'backblaze-b2': {
    label: 'Backblaze B2',
    endpoint: '',
    region: 'us-west-004',
  },
  wasabi: {
    label: 'Wasabi',
    endpoint: '',
    region: 'us-east-1',
  },
  'minio-custom': {
    label: 'MinIO or custom S3',
    endpoint: '',
    region: 'us-east-1',
  },
};
