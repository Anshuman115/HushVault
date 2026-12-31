import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useImportMedia } from './useImportMedia';
import { useLocked } from './useLocked';
import { useTheme } from './useTheme';
import { onSharedUris, takeSharedUris } from '../platform/localLibrary';

type Props = { onImported: () => void };

/**
 * Imports the photos, videos and PDFs other apps share to HushVault into All items. Shares made while the vault is
 * locked wait natively until it is unlocked. It stays mounted behind the lock screen, so an import that ends there
 * still offers to delete the originals after the unlock.
 */
export function SharedImport({ onImported }: Props) {
  const locked = useLocked();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { importFrom, strip, dialog } = useImportMedia(undefined, onImported);

  useEffect(() => {
    if (locked) return undefined;
    const importShared = () => importFrom(takeSharedUris);
    importShared();
    return onSharedUris(importShared);
  }, [locked, importFrom]);

  return (
    <>
      {strip ? (
        <View
          style={{ backgroundColor: colors.background, paddingBottom: bottom }}
        >
          {strip}
        </View>
      ) : null}
      {dialog}
    </>
  );
}
