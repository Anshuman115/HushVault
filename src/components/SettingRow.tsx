import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, type } from '../theme';
import { Icon } from './Icon';

export function SettingRow({
  title,
  detail,
  value,
  onPress,
  control,
  hideDivider = false,
}: {
  title: string;
  detail?: string;
  value?: string;
  onPress?: () => void;
  control?: React.ReactNode;
  hideDivider?: boolean;
}) {
  const content = (
    <View style={[styles.row, hideDivider && styles.noDivider]}>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      {control ??
        (onPress ? (
          <Icon name="chevron" size={16} color={colors.muted} />
        ) : null)}
    </View>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.pressable}
    >
      {content}
    </Pressable>
  ) : (
    content
  );
}

const styles = StyleSheet.create({
  pressable: { minHeight: 58, justifyContent: 'center' },
  row: {
    minHeight: 58,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  noDivider: { borderBottomWidth: 0 },
  copy: { flex: 1, minWidth: 0 },
  title: { ...type.bodyBold, color: colors.textDark },
  detail: { ...type.data, color: colors.muted, marginTop: 3 },
  value: {
    ...type.data,
    color: colors.muted,
    flexShrink: 1,
    textAlign: 'right',
  },
});
