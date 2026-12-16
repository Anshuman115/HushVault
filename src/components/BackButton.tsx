import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Icon } from './Icon';
import { colors } from '../theme';

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      style={styles.back}
    >
      <Icon name="back" size={18} color={colors.textDark} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    width: 48,
    height: 48,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
