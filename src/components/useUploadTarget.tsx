import React, { useCallback, useState } from 'react';
import { Icon } from './Icon';
import { SpaceIcon } from './SpaceIcon';
import { ListRow } from './ListRow';
import { Sheet } from './Sheet';
import { SheetTitle } from './SheetTitle';
import { useToast } from './Toast';
import { useTheme } from './useTheme';
import { formatFree } from '../domain/formatBytes';
import { listSpaces, StorageSpace } from '../platform/cloudVault';
import { size } from '../theme';
import { errorText } from '../domain/errorText';

type Choice = { spaces: StorageSpace[]; start: (key: string | null) => void };

/**
 * `chooseTarget(start)` calls `start(null)` at once unless two or more storage spaces are connected.
 * Then `sheet` asks which one and calls `start` with its key, or with null for Automatic. Render `sheet` once.
 * `canUpload` is whether a space was connected at the last `refreshSpaces`; upload controls show only then.
 */
export function useUploadTarget() {
  const toast = useToast();
  const { colors } = useTheme();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [canUpload, setCanUpload] = useState(false);

  const refreshSpaces = useCallback(
    () =>
      listSpaces()
        .then(spaces => setCanUpload(spaces.length > 0))
        .catch(() => undefined),
    [],
  );

  const chooseTarget = useCallback(
    async (start: Choice['start']) => {
      try {
        const spaces = await listSpaces();
        if (spaces.length < 2) start(null);
        else setChoice({ spaces, start });
      } catch (error) {
        toast(errorText(error, 'Try again.'));
      }
    },
    [toast],
  );

  function pick(key: string | null) {
    choice!.start(key);
    setChoice(null);
  }

  const sheet = (
    <Sheet visible={choice !== null} onClose={() => setChoice(null)}>
      <SheetTitle>Upload to</SheetTitle>
      <ListRow
        leading={
          <Icon name="cloud" size={size.icon} color={colors.textMuted} />
        }
        title="Automatic"
        secondary="Most free space"
        onPress={() => pick(null)}
      />
      {choice?.spaces.map(storageSpace => (
        <ListRow
          key={storageSpace.key}
          leading={<SpaceIcon type={storageSpace.type} />}
          title={storageSpace.label}
          secondary={formatFree(storageSpace.freeBytes)}
          onPress={() => pick(storageSpace.key)}
        />
      ))}
    </Sheet>
  );
  return { chooseTarget, sheet, canUpload, refreshSpaces };
}
