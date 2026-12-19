import type { UploadStatus } from '../platform/cloudVault';

/** What the user reads after an upload run ends. */
export function uploadSummary(status: UploadStatus): string {
  return [
    status.doneItems ? `${status.doneItems} uploaded` : '',
    status.stopped ? 'Upload cancelled' : '',
    ...status.noRoom.map(name => `No storage space has room for ${name}`),
    status.error ?? '',
  ]
    .filter(Boolean)
    .join('. ');
}
