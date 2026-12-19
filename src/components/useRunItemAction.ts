import { useCallback } from 'react';
import { useToast } from './Toast';
import { workingMessage } from '../domain/itemActions';
import { jobOf } from '../domain/jobProgress';
import { RunnableAction, runItemAction } from '../platform/runItemAction';

/**
 * `runItemAction` that shows a working message while a removal runs; the caller's result or error toast replaces it.
 * A job over several items shows its progress strip instead, which the caller mounts.
 */
export function useRunItemAction() {
  const toast = useToast();
  return useCallback(
    (action: RunnableAction, ids: string[], spaceKey: string | null = null) => {
      if (
        action !== 'upload' &&
        action !== 'cancelUpload' &&
        (ids.length === 1 || !jobOf(action))
      ) {
        toast(workingMessage(action, ids.length), { working: true });
      }
      return runItemAction(action, ids, spaceKey);
    },
    [toast],
  );
}
