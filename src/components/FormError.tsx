import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useStyles } from './useTheme';
import { Colors, typography } from '../theme';

/** An error that belongs to a whole form rather than one field. */
export function FormError({ text }: { text: string }) {
  const styles = useStyles(makeStyles);
  return (
    <Text accessibilityRole="alert" style={styles.text}>
      {text}
    </Text>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    text: { ...typography.caption, color: c.danger },
  });
