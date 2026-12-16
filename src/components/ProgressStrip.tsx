import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { ProgressBar } from './ProgressBar';
import { useStyles } from './useTheme';
import { Colors, space, typography } from '../theme';

type Props = {
  label: string;
  /** 0 to 1; leave it out while the total is unknown. */
  value?: number;
  cancelLabel: string;
  onCancel: () => void;
};

/** A slim row under the header for a transfer in progress. */
export function ProgressStrip({ label, value, cancelLabel, onCancel }: Props) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.strip}>
      <View style={styles.row}>
        <Text accessibilityLiveRegion="polite" style={styles.label}>
          {label}
        </Text>
        <Button variant="text" label={cancelLabel} onPress={onCancel} />
      </View>
      <ProgressBar value={value} />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    strip: {
      paddingHorizontal: space.lg,
      paddingBottom: space.sm,
      backgroundColor: c.background,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    label: { ...typography.bodySmall, color: c.text, flex: 1 },
  });
