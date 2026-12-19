import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useStyles } from './useTheme';
import { Colors, space, typography } from '../theme';

export function SheetTitle({ children }: { children: string }) {
  const styles = useStyles(makeStyles);
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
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
  });
