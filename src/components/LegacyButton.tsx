import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  tone?: 'light' | 'dark';
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
};

export function LegacyButton({
  label,
  onPress,
  variant = 'primary',
  tone = 'light',
  disabled = false,
  loading = false,
  icon,
}: Props) {
  const dark = tone === 'dark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variants[variant],
        variant === 'danger' && dark && styles.dangerDark,
        pressed && styles.pressed,
        (disabled || loading) && styles.disabled,
      ]}
    >
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text
        style={[
          styles.label,
          variant === 'secondary' && styles.labelSecondary,
          variant === 'ghost' && styles.labelGhost,
          variant === 'danger' && styles.labelDanger,
          variant === 'danger' && dark && styles.labelDangerDark,
        ]}
      >
        {loading ? 'Working...' : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    minHeight: 52,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: 10,
  },
  icon: { marginTop: -1 },
  label: { ...type.button, color: colors.white },
  labelSecondary: { color: colors.brandDark },
  labelGhost: { color: colors.brandDark },
  labelDanger: { color: colors.danger },
  labelDangerDark: { color: '#f2b8b0' },
  dangerDark: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: '#e8a49c',
  },
  pressed: { opacity: 0.86 },
  disabled: { opacity: 0.4 },
});

const variants: Record<Variant, object> = {
  primary: {
    backgroundColor: colors.brandDark,
    borderWidth: 1,
    borderColor: colors.brandDark,
    borderRadius: radius.pill,
  },
  secondary: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
  },
  danger: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.dangerDeep,
  },
};
