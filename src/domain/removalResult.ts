/** What a removal over a list of ids did: `skipped` ids were in a state the action does not apply to, `failed` ids hit an error; both are unchanged. */
export type RemovalResult = {
  done: string[];
  skipped: string[];
  failed: { id: string; reason: string }[];
};

/** For an action on one item: throws the reason when the item was not removed. */
export function requireRemoved(result: RemovalResult, skippedMessage: string) {
  if (result.failed.length) throw new Error(result.failed[0].reason);
  if (!result.done.length) throw new Error(skippedMessage);
}
