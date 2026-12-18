import { useCallback } from 'react';
import { useToast } from './Toast';
import { FolderEdit, undoEdits } from '../domain/folderEdits';
import {
  addToFolder,
  listLibrary,
  moveToFolder,
  removeFromFolder,
} from '../platform/localLibrary';
import { errorText } from '../domain/errorText';

function apply(edit: FolderEdit) {
  switch (edit.kind) {
    case 'add':
      return addToFolder(edit.target, edit.ids);
    case 'remove':
      return removeFromFolder(edit.source, edit.ids);
    case 'move':
      return moveToFolder(edit.source, edit.target, edit.ids);
  }
}

/**
 * Returns a function that applies a folder edit and toasts `message` with an Undo that restores the membership the
 * folders had just before it. `onUndone`, when given, runs after an Undo.
 */
export function useFolderEdit(onUndone?: () => void) {
  const toast = useToast();
  return useCallback(
    async (edit: FolderEdit, message: string) => {
      const before = (await listLibrary()).folders;
      await apply(edit);
      const undo = undoEdits(before, edit);
      toast(message, {
        action: {
          label: 'Undo',
          onPress: async () => {
            try {
              for (const step of undo) await apply(step);
              toast('Undone');
              onUndone?.();
            } catch (error) {
              toast(errorText(error, 'Try again.'));
            }
          },
        },
      });
    },
    [toast, onUndone],
  );
}
