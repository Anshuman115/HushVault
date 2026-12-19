import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon } from './Icon';
import { useStyles, useTheme } from './useTheme';
import { Colors, media } from '../theme';

/** Selection circle for gallery tiles. */
export function CheckMark({ checked }: { checked: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.circle, checked && styles.checked]}>
      {checked ? <Icon name="check" size={16} color={colors.onAccent} /> : null}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    circle: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: media.foreground,
      backgroundColor: media.shade,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checked: { backgroundColor: c.accent, borderColor: c.accent },
  });
