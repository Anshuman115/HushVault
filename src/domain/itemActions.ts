import type { LibraryItem } from '../platform/localLibrary';
import type { RemovalResult } from './removalResult';

export type ItemAction =
  | 'upload'
  | 'removeFromPhone'
  | 'removeFromCloud'
  | 'exportToPhone'
  | 'deleteFromBoth';

/** Why an action does not apply to an item. */
type SkipReason =
  | 'uploading'
  | 'uploadRunning'
  | 'alreadyInCloud'
  | 'notInCloud'
  | 'notOnPhone'
  | 'notConnected';

type ActionItem = Pick<LibraryItem, 'id' | 'state' | 'spaceConnected'>;

type RunState = {
  /** An upload run is active. */
  active: boolean;
  /** The item is in the active run, waiting or being sent. */
  inRun: boolean;
};

/** The one availability rule: null when `action` applies to the item. */
function skipReason(
  action: ItemAction,
  item: Pick<LibraryItem, 'state' | 'spaceConnected'>,
  run: RunState,
): SkipReason | null {
  if (run.inRun) return 'uploading';
  // One cloud writer at a time; removing the phone copy and exporting leave the cloud alone.
  const readsLocalOnly =
    action === 'removeFromPhone' || action === 'exportToPhone';
  if (run.active && !readsLocalOnly) return 'uploadRunning';
  switch (item.state) {
    case 'onPhone':
      return action === 'upload' ||
        action === 'deleteFromBoth' ||
        action === 'exportToPhone'
        ? null
        : 'notInCloud';
    case 'uploaded':
      if (action === 'upload') return 'alreadyInCloud';
      // The cloud copy can only be deleted through a connected space.
      if (readsLocalOnly) return null;
      return item.spaceConnected ? null : 'notConnected';
    case 'cloudOnly':
      if (action === 'deleteFromBoth') {
        return item.spaceConnected ? null : 'notConnected';
      }
      return 'notOnPhone';
  }
}

/** Per action, whether it is available; `cancelUpload` is the only action of an item in the running upload. */
export function availableActions(
  item: Pick<LibraryItem, 'state' | 'spaceConnected'>,
  run: RunState,
): Record<ItemAction | 'cancelUpload', boolean> {
  return {
    upload: skipReason('upload', item, run) === null,
    removeFromPhone: skipReason('removeFromPhone', item, run) === null,
    removeFromCloud: skipReason('removeFromCloud', item, run) === null,
    exportToPhone: skipReason('exportToPhone', item, run) === null,
    deleteFromBoth: skipReason('deleteFromBoth', item, run) === null,
    cancelUpload: run.inRun,
  };
}

type Eligibility = {
  ids: string[];
  skipped: number;
  reasons: Partial<Record<SkipReason, number>>;
};

/** The ids `action` applies to among `items`, and why it skips the others. `runIds` are empty when no run is active. */
export function eligibility(
  items: ActionItem[],
  action: ItemAction,
  active: boolean,
  runIds: ReadonlySet<string>,
): Eligibility {
  const result: Eligibility = { ids: [], skipped: 0, reasons: {} };
  for (const item of items) {
    const reason = skipReason(action, item, {
      active,
      inRun: runIds.has(item.id),
    });
    if (reason === null) result.ids.push(item.id);
    else {
      result.skipped += 1;
      result.reasons[reason] = (result.reasons[reason] ?? 0) + 1;
    }
  }
  return result;
}

const REASON_TEXT: Record<SkipReason, string> = {
  uploading: 'uploading',
  uploadRunning: 'blocked until the upload finishes',
  alreadyInCloud: 'already in the cloud',
  notInCloud: 'not in the cloud',
  notOnPhone: 'not on this phone',
  notConnected: 'on a storage space that is not connected',
};

export function countText(count: number) {
  return `${count} item${count === 1 ? '' : 's'}`;
}

/** The sentence a confirmation adds when some selected items are skipped; empty when none are. */
export function skippedText({ skipped, reasons }: Eligibility) {
  if (!skipped) return '';
  const because = (Object.keys(reasons) as SkipReason[]).map(reason => {
    const count = reasons[reason]!;
    const verb = count === 1 ? 'is' : 'are';
    return skipped === count
      ? `${count === 1 ? 'it' : 'they'} ${verb} ${REASON_TEXT[reason]}`
      : `${count} ${verb} ${REASON_TEXT[reason]}`;
  });
  return `${countText(skipped)} ${
    skipped === 1 ? 'is' : 'are'
  } skipped because ${because.join(' and ')}.`;
}

/** The toast shown while a removal or an export runs. */
export function workingMessage(
  action: Exclude<ItemAction, 'upload'>,
  count: number,
) {
  const items = countText(count);
  return {
    removeFromPhone: `Removing ${items} from phone`,
    removeFromCloud: `Removing ${items} from cloud`,
    exportToPhone: `Exporting ${items}`,
    deleteFromBoth: `Deleting ${items}`,
  }[action];
}

/** The toast after a removal or an export. */
export function removalMessage(
  action: Exclude<ItemAction, 'upload'>,
  { done, skipped, failed, cancelled }: RemovalResult,
) {
  if (
    action === 'deleteFromBoth' &&
    !failed.length &&
    !skipped.length &&
    !cancelled.length
  ) {
    return `Deleted ${countText(done.length)}`;
  }
  const doneText = {
    removeFromPhone: `${done.length} removed from phone`,
    removeFromCloud: `${done.length} removed from cloud`,
    exportToPhone: `${done.length} exported to phone`,
    deleteFromBoth: `${done.length} deleted`,
  }[action];
  return [
    done.length ? doneText : '',
    failed.length
      ? `${failed.length} failed: ${[
          ...new Set(failed.map(entry => entry.reason)),
        ].join('; ')}`
      : '',
    skipped.length
      ? `${skipped.length} skipped${
          action === 'exportToPhone' ? ': download first' : ''
        }`
      : '',
    cancelled.length ? `${cancelled.length} cancelled` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Where a Delete removes items, from the states of the items it deletes. */
function deleteScope(states: LibraryItem['state'][]) {
  if (states.every(state => state === 'onPhone')) return 'this phone';
  if (states.every(state => state === 'cloudOnly')) return 'the cloud space';
  return 'this phone and the cloud';
}

/**
 * The dialog before Remove from phone, Remove from cloud or Delete; `skipped` is the `skippedText` sentence.
 * `states` are those of the items Delete removes.
 */
export function confirmation(
  action: Exclude<ItemAction, 'upload' | 'exportToPhone'>,
  count: number,
  skipped: string,
  states: LibraryItem['state'][] = [],
) {
  const subject = count === 1 ? 'this item' : countText(count);
  switch (action) {
    case 'removeFromPhone':
      return {
        title: `Remove ${subject} from this phone?`,
        message: skipped,
        confirmLabel: 'Remove',
      };
    case 'removeFromCloud':
      return {
        title: `Remove ${subject} from the cloud?`,
        message: skipped,
        confirmLabel: 'Remove',
      };
    case 'deleteFromBoth':
      return {
        title: count === 1 ? 'Delete this item?' : `Delete ${count} items?`,
        message: [
          `${count === 1 ? 'It is' : 'They are'} deleted from ${deleteScope(
            states,
          )}. This cannot be undone.`,
          skipped,
        ]
          .filter(Boolean)
          .join(' '),
        confirmLabel: 'Delete',
      };
  }
}
