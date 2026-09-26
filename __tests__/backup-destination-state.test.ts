import {
  clearBackupDestinationState,
  readBackupDestinationState,
  writeBackupDestinationState,
} from '../src/providers/connectionStore.web';

beforeEach(async () => {
  await clearBackupDestinationState();
});

test('persists destination epochs and rejects a generation rollback', async () => {
  await writeBackupDestinationState({
    connectionId: 'connection-old',
    startsAfter: -1,
    generation: 1,
  });
  await writeBackupDestinationState({
    connectionId: 'connection-new',
    startsAfter: 4,
    generation: 2,
  });

  await expect(readBackupDestinationState()).resolves.toEqual({
    connectionId: 'connection-new',
    startsAfter: 4,
    generation: 2,
  });
  await expect(
    writeBackupDestinationState({
      connectionId: 'connection-old',
      startsAfter: 0,
      generation: 1,
    }),
  ).rejects.toThrow('generation');
});
