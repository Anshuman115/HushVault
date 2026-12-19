import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useStyles, useTheme } from './useTheme';
import { Colors, space, typography } from '../theme';

export function LoadingState({ label }: { label?: string }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View accessibilityRole="progressbar" style={styles.wrap}>
      <ActivityIndicator color={colors.accent} size="large" />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    wrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.lg,
    },
    label: { ...typography.bodySmall, color: c.textMuted },
  });
