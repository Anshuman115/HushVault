import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from './useTheme';
import { radii, size, space, typography } from '../theme';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'filled' | 'tonal' | 'text';
  destructive?: boolean;
  loading?: boolean;
  disabled?: boolean;
};

export function Button({
  label,
  onPress,
  variant = 'filled',
  destructive,
  loading,
  disabled,
}: Props) {
  const { colors } = useTheme();
  const tone = destructive ? colors.danger : colors.accent;
  const softTone = destructive ? colors.dangerSoft : colors.accentSoft;
  const background = { filled: tone, tonal: softTone, text: 'transparent' }[
    variant
  ];
  const foreground = variant === 'filled' ? colors.onAccent : tone;
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: loading }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={{ color: colors.ripple }}
      style={[
        styles.button,
        variant === 'text' && styles.textButton,
        { backgroundColor: background },
        inactive && styles.inactive,
      ]}
    >
      <Text
        style={[styles.label, { color: foreground }, loading && styles.hidden]}
      >
        {label}
      </Text>
      {loading ? (
        <ActivityIndicator
          color={foreground}
          size="small"
          style={styles.spinner}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: size.button,
    minWidth: 64,
    borderRadius: radii.medium,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  textButton: { paddingHorizontal: space.md },
  label: typography.labelLarge,
  hidden: { opacity: 0 },
  spinner: { position: 'absolute' },
  inactive: { opacity: 0.4 },
});
