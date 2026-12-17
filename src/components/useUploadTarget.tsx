import React, { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Icon } from './Icon';
import { ListRow } from './ListRow';
import { Sheet } from './Sheet';
import { useToast } from './Toast';
import { useStyles, useTheme } from './useTheme';
import { formatFree } from '../domain/formatBytes';
import { listSpaces, StorageSpace } from '../platform/cloudVault';
import { Colors, size, space, typography } from '../theme';

type Choice = { spaces: StorageSpace[]; start: (key: string | null) => void };

/**
 * `chooseTarget(start)` calls `start(null)` at once unless two or more storage spaces are connected.
 * Then `sheet` asks which one and calls `start` with its key, or with null for Automatic. Render `sheet` once.
 */
export function useUploadTarget() {
  const toast = useToast();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [choice, setChoice] = useState<Choice | null>(null);

  const chooseTarget = useCallback(
    async (start: Choice['start']) => {
      try {
        const spaces = await listSpaces();
        if (spaces.length < 2) start(null);
        else setChoice({ spaces, start });
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Try again.');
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
      <Text accessibilityRole="header" style={styles.title}>
        Upload to
      </Text>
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
          leading={
            <Icon name="drive" size={size.icon} color={colors.textMuted} />
          }
          title={storageSpace.label}
          secondary={formatFree(storageSpace.freeBytes)}
          onPress={() => pick(storageSpace.key)}
        />
      ))}
    </Sheet>
  );
  return { chooseTarget, sheet };
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    title: {
      ...typography.title,
      color: c.text,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
    },
  });
