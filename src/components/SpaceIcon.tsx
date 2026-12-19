import React from 'react';
import { Icon } from './Icon';
import { useTheme } from './useTheme';
import type { StorageSpace } from '../platform/cloudVault';
import { size } from '../theme';

/** The glyph of a storage space: a drive for Google Drive, a bucket for R2 and S3. */
export function SpaceIcon({ type }: { type: StorageSpace['type'] }) {
  const { colors } = useTheme();
  return (
    <Icon
      name={type === 'gdrive' ? 'drive' : 'bucket'}
      size={size.icon}
      color={colors.textMuted}
    />
  );
}
