import { mergeRevisions } from '../src/backup/destinationHistory';
import { RestoreSession } from '../src/backup/restoreSession';

test('same revision deduplicates and edited versions survive', () => {
  const a = {
    vaultId: 'v',
    itemId: 'i',
    revisionId: 'r1',
    digest: 'd1',
    sourceId: 'old',
  };
  expect(mergeRevisions([a], [{ ...a, sourceId: 'new' }])).toHaveLength(1);
  expect(
    mergeRevisions([a], [{ ...a, revisionId: 'r2', digest: 'd2' }]),
  ).toHaveLength(2);
  expect(() => mergeRevisions([a], [{ ...a, digest: 'other' }])).toThrow(
    'corrupt',
  );
});

test('restore stages sources and commits only after explicit confirmation', async () => {
  const session = new RestoreSession();
  await session.addSource({ id: 's1', vaultId: 'v', revisions: [] });
  await expect(session.commit(false)).resolves.toEqual({
    revisions: [],
    partial: false,
  });
});

test('cancel closes staging without producing a live restore', async () => {
  const session = new RestoreSession();
  await session.addSource({ id: 's1', vaultId: 'v', revisions: [] });
  await session.cancel();
  await expect(session.commit(true)).rejects.toThrow('closed');
});

test('missing source requires an explicit partial restore choice', async () => {
  const session = new RestoreSession();
  await session.addSource({
    id: 'missing',
    vaultId: 'v',
    revisions: [],
    available: false,
  });
  await expect(session.commit(false)).rejects.toThrow('partial');
  await expect(session.commit(true)).resolves.toEqual({
    revisions: [],
    partial: true,
  });
});
