import React, { useCallback, useState } from 'react';
import { Dialog } from './Dialog';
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
 * `chooseTarget(start)` asks to connect a storage space when none is connected (Connect runs `openSpaces`),
 * and calls `start(null)` at once unless two or more are connected.
 * Then `sheet` asks which one and calls `start` with its key, or with null for Automatic. Render `sheet` once.
 * With `automatic` it never asks which one.
 */
export function useUploadTarget(openSpaces: () => void) {
  const toast = useToast();
  const { colors } = useTheme();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [connecting, setConnecting] = useState(false);

  const chooseTarget = useCallback(
    async (start: Choice['start'], automatic = false) => {
      try {
        const spaces = await listSpaces();
        if (!spaces.length) setConnecting(true);
        else if (automatic || spaces.length < 2) start(null);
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
    <>
      <Dialog
        visible={connecting}
        title="Connect a storage space"
        message="Upload sends encrypted copies to a Google Drive account, a Cloudflare R2 bucket or an S3-compatible bucket."
        confirmLabel="Connect"
        cancelLabel="Not now"
        onConfirm={() => {
          setConnecting(false);
          openSpaces();
        }}
        onClose={() => setConnecting(false)}
      />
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
    </>
  );
  return { chooseTarget, sheet };
}
