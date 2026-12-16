import { countText, ItemAction, removalMessage } from '../domain/itemActions';
import {
  cancelUpload,
  deleteFromBoth,
  removeFromCloud,
  startUpload,
} from './cloudVault';
import { removeFromPhone } from './localLibrary';

export type RunnableAction = ItemAction | 'cancelUpload';

/**
 * Runs an item action through the list API. Resolves the text to toast and the ids a removal finished;
 * rejects with the native error when the whole call fails.
 */
export async function runItemAction(
  action: RunnableAction,
  ids: string[],
): Promise<{ message: string; done: string[] }> {
  if (action === 'upload') {
    await startUpload(ids);
    return { message: `Uploading ${countText(ids.length)}`, done: [] };
  }
  if (action === 'cancelUpload') {
    await cancelUpload();
    return { message: 'Upload cancelled', done: [] };
  }
  const remove = { removeFromPhone, removeFromCloud, deleteFromBoth }[action];
  const result = await remove(ids);
  return { message: removalMessage(action, result), done: result.done };
}
