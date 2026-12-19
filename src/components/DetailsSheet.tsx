import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from './Sheet';
import { useStyles } from './useTheme';
import { formatBytes } from '../domain/formatBytes';
import { formatDuration } from '../domain/formatDuration';
import type { LibraryItem } from '../platform/localLibrary';
import { Colors, size, space, typography } from '../theme';

type Props = {
  visible: boolean;
  item: LibraryItem;
  /** The item is in the running upload. */
  uploading: boolean;
  onClose: () => void;
};

const STATE_LABELS = {
  onPhone: 'Phone only',
  uploaded: 'Phone and cloud',
  cloudOnly: 'Cloud only',
};

/** The item's facts as plain rows. */
export function DetailsSheet({ visible, item, uploading, onClose }: Props) {
  const styles = useStyles(makeStyles);
  const rows: Array<[string, string]> = [
    ['Name', item.name],
    [
      'Date taken',
      new Date(item.takenAt).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    ],
    ['Size', formatBytes(item.size)],
    ['Type', item.mimeType],
  ];
  if (item.kind === 'video' && item.durationMs !== undefined)
    rows.push(['Duration', formatDuration(item.durationMs)]);
  rows.push(['State', uploading ? 'Uploading' : STATE_LABELS[item.state]]);
  if (item.spaceLabel) rows.push(['Storage space', item.spaceLabel]);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" style={styles.title}>
        Details
      </Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </Sheet>
  );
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
    row: {
      minHeight: size.button,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.lg,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
    },
    label: { ...typography.bodySmall, color: c.textMuted, width: 104 },
    value: { ...typography.body, color: c.text, flex: 1 },
  });
