import React, { useCallback, useState } from 'react';
import { Dialog } from './Dialog';
import { JobStrip } from './JobStrip';
import { useToast } from './Toast';
import { errorText } from '../domain/errorText';
import {
  deleteSummary,
  importSummary,
  originalsText,
} from '../domain/importSummary';
import {
  deleteOriginals,
  importMedia as importLibraryMedia,
} from '../platform/localLibrary';
import { pickMedia } from '../platform/mediaPicker';

/**
 * `importMedia` opens the picker and imports what is picked, `importFrom` imports the URIs of another source, both
 * into `folderId` when given; `onImported` runs after items were stored. Render `strip` where progress shows and
 * `dialog` once.
 */
export function useImportMedia(folderId?: string, onImported?: () => void) {
  const toast = useToast();
  const [importing, setImporting] = useState(false);
  const [showStrip, setShowStrip] = useState(false);
  // The originals the user is asked to delete after an import, and whether their copies lack the location.
  const [originals, setOriginals] = useState<{
    uris: string[];
    locationLost: boolean;
  } | null>(null);

  const importFrom = useCallback(
    async (source: () => Promise<string[]>) => {
      setImporting(true);
      try {
        const uris = await source();
        if (!uris.length) return;
        if (uris.length > 1) setShowStrip(true);
        const result = await importLibraryMedia(uris, folderId);
        toast(importSummary(result));
        if (result.stored.length) {
          // A share can arrive while the question about an earlier one is still open.
          setOriginals(asked => ({
            uris: [...new Set([...(asked?.uris ?? []), ...result.stored])],
            locationLost: asked?.locationLost || !result.locationKept,
          }));
          onImported?.();
        }
      } catch (error) {
        toast(errorText(error, 'The file could not be imported.'));
      } finally {
        setShowStrip(false);
        setImporting(false);
      }
    },
    [toast, folderId, onImported],
  );

  async function importMedia() {
    if (!importing) await importFrom(pickMedia);
  }

  async function deleteImportedOriginals() {
    const { uris } = originals!;
    setOriginals(null);
    try {
      const result = await deleteOriginals(uris);
      toast(result ? deleteSummary(result) : 'Originals kept');
    } catch (error) {
      toast(errorText(error, 'The originals could not be deleted.'));
    }
  }

  const dialog = (
    <Dialog
      visible={originals !== null}
      title={`Delete ${originalsText(
        originals?.uris.length ?? 0,
      )} from your phone?`}
      message={
        originals?.locationLost
          ? 'Your copies stay in HushVault, but without the location saved in the originals. To keep it, allow HushVault to access photos in Android settings and import them again.'
          : 'Your copies stay in HushVault. Android asks you to confirm.'
      }
      confirmLabel="Delete"
      cancelLabel="Keep"
      destructive
      onConfirm={deleteImportedOriginals}
      onClose={() => setOriginals(null)}
    />
  );
  const strip = showStrip ? <JobStrip job="import" /> : null;
  return { importMedia, importFrom, importing, strip, dialog };
}
