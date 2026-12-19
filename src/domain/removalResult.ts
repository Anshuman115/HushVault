/**
 * What a removal over a list of ids did: `skipped` ids were in a state the action does not apply to, `failed` ids hit
 * an error, `cancelled` ids were not started because the job was cancelled; all three are unchanged.
 */
export type RemovalResult = {
  done: string[];
  skipped: string[];
  failed: { id: string; reason: string }[];
  cancelled: string[];
};
