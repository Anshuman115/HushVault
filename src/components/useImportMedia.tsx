import React, { useState } from 'react';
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
 * `importMedia` opens the picker and imports what is picked, into `folderId` when given; `onImported`
 * runs after items were stored. Render `strip` where progress shows and `dialog` once.
 */
export function useImportMedia(folderId?: string, onImported?: () => void) {
  const toast = useToast();
  const [importing, setImporting] = useState(false);
  const [showStrip, setShowStrip] = useState(false);
  // The picked URIs whose originals the user is asked to delete after an import.
  const [originals, setOriginals] = useState<string[] | null>(null);

  async function importMedia() {
    if (importing) return;
    setImporting(true);
    try {
      const uris = await pickMedia();
      if (!uris.length) return;
      if (uris.length > 1) setShowStrip(true);
      const result = await importLibraryMedia(uris, folderId);
      toast(importSummary(result));
      if (result.stored.length) {
        setOriginals(result.stored);
        onImported?.();
      }
    } catch (error) {
      toast(errorText(error, 'The file could not be imported.'));
    } finally {
      setShowStrip(false);
      setImporting(false);
    }
  }

  async function deletePickedOriginals() {
    const uris = originals!;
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
      title={`Delete ${originalsText(originals?.length ?? 0)} from your phone?`}
      message="Your copies stay in HushVault. Android asks you to confirm."
      confirmLabel="Delete"
      cancelLabel="Keep"
      destructive
      onConfirm={deletePickedOriginals}
      onClose={() => setOriginals(null)}
    />
  );
  const strip = showStrip ? <JobStrip job="import" /> : null;
  return { importMedia, importing, strip, dialog };
}
