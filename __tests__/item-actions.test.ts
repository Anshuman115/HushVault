import {
  availableActions,
  confirmation,
  eligibility,
  ItemAction,
  removalMessage,
  skippedText,
} from '../src/domain/itemActions';
import { formatDuration } from '../src/domain/formatDuration';

type State = 'onPhone' | 'uploaded' | 'cloudOnly';
const idle = { active: false, inRun: false };
const running = { active: true, inRun: false };
const inRun = { active: true, inRun: true };

function offered(state: State, run = idle, spaceConnected = true): string[] {
  const actions = availableActions({ state, spaceConnected }, run);
  return Object.entries(actions)
    .filter(([, available]) => available)
    .map(([action]) => action);
}

describe('availability by state', () => {
  test.each([
    ['onPhone', true, ['upload', 'exportToPhone', 'deleteFromBoth']],
    [
      'uploaded',
      true,
      ['removeFromPhone', 'removeFromCloud', 'exportToPhone', 'deleteFromBoth'],
    ],
    ['cloudOnly', true, ['deleteFromBoth']],
    ['cloudOnly', false, []],
  ] as const)(
    '%s with its space connected: %s',
    (state, connected, expected) => {
      expect(offered(state, idle, connected)).toEqual(expected);
    },
  );

  test('an Uploaded item on a disconnected space can only have its phone copy removed or exported', () => {
    expect(offered('uploaded', idle, false)).toEqual([
      'removeFromPhone',
      'exportToPhone',
    ]);
  });
});

describe('while an upload runs', () => {
  test.each(['onPhone', 'uploaded', 'cloudOnly'] as const)(
    'a %s item outside the run can only have its phone copy removed or exported',
    state => {
      expect(offered(state, running)).toEqual(
        {
          onPhone: ['exportToPhone'],
          uploaded: ['removeFromPhone', 'exportToPhone'],
          cloudOnly: [],
        }[state],
      );
    },
  );

  test.each(['onPhone', 'uploaded', 'cloudOnly'] as const)(
    'a %s item in the run can only cancel the upload',
    state => {
      expect(offered(state, inRun)).toEqual(['cancelUpload']);
    },
  );
});

describe('a selection', () => {
  const items = [
    { id: 'phone', state: 'onPhone', spaceConnected: false },
    { id: 'up', state: 'uploaded', spaceConnected: true },
    { id: 'upAway', state: 'uploaded', spaceConnected: false },
    { id: 'cloud', state: 'cloudOnly', spaceConnected: true },
    { id: 'away', state: 'cloudOnly', spaceConnected: false },
  ] as const;

  test.each([
    ['upload', ['phone'], { alreadyInCloud: 2, notOnPhone: 2 }],
    ['removeFromPhone', ['up', 'upAway'], { notInCloud: 1, notOnPhone: 2 }],
    [
      'removeFromCloud',
      ['up'],
      { notInCloud: 1, notConnected: 1, notOnPhone: 2 },
    ],
    ['exportToPhone', ['phone', 'up', 'upAway'], { notOnPhone: 2 }],
    ['deleteFromBoth', ['phone', 'up', 'cloud'], { notConnected: 2 }],
  ] as const)(
    '%s keeps %j and names why it skips the rest',
    (action, ids, reasons) => {
      const result = eligibility([...items], action, false, new Set());
      expect(result.ids).toEqual(ids);
      expect(result.skipped).toBe(items.length - ids.length);
      expect(result.reasons).toEqual(reasons);
    },
  );

  test('items in the run are skipped as uploading and nothing else is allowed but Remove from phone and Export', () => {
    const run = new Set(['phone']);
    const all = (action: ItemAction) =>
      eligibility([...items], action, true, run);
    expect(all('upload').ids).toEqual([]);
    expect(all('removeFromCloud').ids).toEqual([]);
    expect(all('deleteFromBoth').ids).toEqual([]);
    expect(all('removeFromPhone').ids).toEqual(['up', 'upAway']);
    expect(all('removeFromPhone').reasons).toEqual({
      uploading: 1,
      notOnPhone: 2,
    });
    expect(all('exportToPhone').ids).toEqual(['up', 'upAway']);
  });
});

describe('wording', () => {
  test('a skipped sentence names one reason or splits several', () => {
    expect(
      skippedText({ ids: [], skipped: 2, reasons: { notInCloud: 2 } }),
    ).toBe('2 items are skipped because they are not in the cloud.');
    expect(
      skippedText({ ids: [], skipped: 1, reasons: { notOnPhone: 1 } }),
    ).toBe('1 item is skipped because it is not on this phone.');
    expect(
      skippedText({
        ids: [],
        skipped: 3,
        reasons: { notInCloud: 2, uploading: 1 },
      }),
    ).toBe(
      '3 items are skipped because 2 are not in the cloud and 1 is uploading.',
    );
    expect(skippedText({ ids: [], skipped: 0, reasons: {} })).toBe('');
  });

  test('confirmations use singular wording for one item', () => {
    expect(confirmation('deleteFromBoth', 1, '', ['onPhone'])).toMatchObject({
      title: 'Delete this item?',
      message: 'It is deleted from this phone. This cannot be undone.',
    });
    expect(
      confirmation('removeFromPhone', 3, '2 items are skipped.').title,
    ).toBe('Remove 3 items from this phone?');
  });

  test('Delete says where items are deleted from, by state', () => {
    const message = (states: Parameters<typeof confirmation>[3]) =>
      confirmation('deleteFromBoth', states!.length, '', states).message;
    expect(message(['cloudOnly'])).toBe(
      'It is deleted from the cloud space. This cannot be undone.',
    );
    expect(message(['uploaded'])).toBe(
      'It is deleted from this phone and the cloud. This cannot be undone.',
    );
    expect(message(['onPhone', 'onPhone'])).toBe(
      'They are deleted from this phone. This cannot be undone.',
    );
    expect(message(['onPhone', 'cloudOnly', 'uploaded'])).toBe(
      'They are deleted from this phone and the cloud. This cannot be undone.',
    );
  });

  test('a removal toast reports done, failed with reason, and skipped', () => {
    const failed = (id: string, reason: string) => ({ id, reason });
    expect(
      removalMessage('removeFromPhone', {
        done: ['a', 'b', 'c'],
        skipped: [],
        failed: [],
        cancelled: [],
      }),
    ).toBe('3 removed from phone');
    expect(
      removalMessage('deleteFromBoth', {
        done: ['a', 'b'],
        skipped: [],
        failed: [],
        cancelled: [],
      }),
    ).toBe('Deleted 2 items');
    expect(
      removalMessage('deleteFromBoth', {
        done: ['a', 'b'],
        skipped: [],
        failed: [failed('c', 'Drive request failed with 500')],
        cancelled: [],
      }),
    ).toBe('2 deleted, 1 failed: Drive request failed with 500');
    expect(
      removalMessage('removeFromCloud', {
        done: [],
        skipped: ['a'],
        failed: [],
        cancelled: [],
      }),
    ).toBe('1 skipped');
    expect(
      removalMessage('deleteFromBoth', {
        done: ['a', 'b'],
        skipped: ['c'],
        failed: [{ id: 'd', reason: 'No network' }],
        cancelled: ['e', 'f', 'g'],
      }),
    ).toBe('2 deleted, 1 failed: No network, 1 skipped, 3 cancelled');
    expect(
      removalMessage('deleteFromBoth', {
        done: ['a'],
        skipped: [],
        failed: [],
        cancelled: ['b'],
      }),
    ).toBe('1 deleted, 1 cancelled');
  });

  test('an export toast reports done, failed with reason, and skipped as download first', () => {
    expect(
      removalMessage('exportToPhone', {
        done: ['a', 'b', 'c'],
        skipped: [],
        failed: [],
        cancelled: [],
      }),
    ).toBe('3 exported to phone');
    expect(
      removalMessage('exportToPhone', {
        done: ['a', 'b'],
        skipped: ['c'],
        failed: [],
        cancelled: [],
      }),
    ).toBe('2 exported to phone, 1 skipped: download first');
    expect(
      removalMessage('exportToPhone', {
        done: ['a'],
        skipped: [],
        failed: [{ id: 'b', reason: 'No space left' }],
        cancelled: [],
      }),
    ).toBe('1 exported to phone, 1 failed: No space left');
  });
});

test('video durations read as minutes and seconds, with hours from one hour', () => {
  expect(formatDuration(5000)).toBe('0:05');
  expect(formatDuration(75_000)).toBe('1:15');
  expect(formatDuration(3_725_000)).toBe('1:02:05');
});
