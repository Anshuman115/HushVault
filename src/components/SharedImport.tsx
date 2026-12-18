import { useEffect } from 'react';
import { useToast } from './Toast';
import { importSummary } from '../domain/importSummary';
import {
  importMedia,
  onSharedUris,
  takeSharedUris,
} from '../platform/localLibrary';

type Props = { onImported: () => void };

/**
 * Imports the photos and videos other apps share to HushVault into All items. It is mounted only while the
 * vault is unlocked; shares made while it is locked wait natively until the next mount takes them.
 */
export function SharedImport({ onImported }: Props) {
  const toast = useToast();

  useEffect(() => {
    async function importShared() {
      try {
        const uris = await takeSharedUris();
        if (!uris.length) return;
        toast(importSummary(await importMedia(uris)));
        onImported();
      } catch (error) {
        toast(
          error instanceof Error
            ? error.message
            : 'The shared items could not be imported.',
        );
      }
    }
    importShared();
    return onSharedUris(importShared);
  }, [toast, onImported]);

  return null;
}
