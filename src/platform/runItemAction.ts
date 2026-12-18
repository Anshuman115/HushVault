import { countText, ItemAction, removalMessage } from '../domain/itemActions';
import {
  cancelUpload,
  deleteFromBoth,
  removeFromCloud,
  startUpload,
} from './cloudVault';
import { exportToPhone, removeFromPhone } from './localLibrary';

export type RunnableAction = ItemAction | 'cancelUpload';

/**
 * Runs an item action through the list API. Resolves the text to toast and the ids a removal finished;
 * rejects with the native error when the whole call fails. `spaceKey` is the space an upload goes to; null picks one automatically.
 */
export async function runItemAction(
  action: RunnableAction,
  ids: string[],
  spaceKey: string | null = null,
): Promise<{ message: string; done: string[] }> {
  if (action === 'upload') {
    await startUpload(ids, spaceKey);
    return { message: `Uploading ${countText(ids.length)}`, done: [] };
  }
  if (action === 'cancelUpload') {
    await cancelUpload();
    return { message: 'Upload cancelled', done: [] };
  }
  const run = {
    removeFromPhone,
    removeFromCloud,
    deleteFromBoth,
    exportToPhone,
  }[action];
  const result = await run(ids);
  return { message: removalMessage(action, result), done: result.done };
}
