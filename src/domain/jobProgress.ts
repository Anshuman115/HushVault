import type { ItemAction } from './itemActions';

/** The long jobs that report progress and can be cancelled. */
export type JobName = 'import' | 'export' | 'removeFromCloud' | 'delete';

/** `done` of `total` items are handled, whether done, skipped or failed. */
export type JobProgress = { job: JobName; done: number; total: number };

const LABELS: Record<JobName, string> = {
  import: 'Importing',
  export: 'Exporting',
  removeFromCloud: 'Removing from cloud',
  delete: 'Deleting',
};

/** The progress strip text, such as "Removing from cloud 12 of 40". */
export function jobText(job: JobName, progress: JobProgress | null) {
  return progress && progress.job === job
    ? `${LABELS[job]} ${progress.done} of ${progress.total}`
    : `${LABELS[job]}`;
}

/** The job an item action runs as; null for an action that finishes at once. */
export function jobOf(action: ItemAction): JobName | null {
  switch (action) {
    case 'exportToPhone':
      return 'export';
    case 'removeFromCloud':
      return 'removeFromCloud';
    case 'deleteFromBoth':
      return 'delete';
    default:
      return null;
  }
}
