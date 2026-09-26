import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';
import { BrandMark } from './BrandMark';
import { Icon } from './Icon';

type Props = {
  title?: string;
  onBack?: () => void;
  onSettings?: () => void;
  onLock?: () => void;
  dark?: boolean;
};

export function AppHeader({
  title = 'HushVault',
  onBack,
  onSettings,
  onLock,
  dark = false,
}: Props) {
  const ink = dark ? colors.ivory : colors.textDark;
  return (
    <View style={styles.row}>
      {onBack ? (
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={onBack}
          style={styles.iconButton}
        >
          <Icon name="back" size={18} color={ink} />
        </Pressable>
      ) : (
        <View style={styles.brandRow}>
          <BrandMark size="compact" tone={dark ? 'dark' : 'light'} />
          <Text style={[styles.wordmark, { color: ink }]}>{title}</Text>
        </View>
      )}
      {onBack ? (
        <Text style={[styles.title, { color: ink }]}>{title}</Text>
      ) : null}
      <View style={styles.actions}>
        {onSettings ? (
          <Pressable
            accessibilityLabel="Settings"
            accessibilityRole="button"
            onPress={onSettings}
            style={styles.iconButton}
          >
            <Icon name="settings" size={18} color={ink} />
          </Pressable>
        ) : null}
        {onLock ? (
          <Pressable
            accessibilityLabel="Lock vault"
            accessibilityRole="button"
            onPress={onLock}
            style={styles.iconButton}
          >
            <Icon name="lock" size={18} color={ink} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  wordmark: { ...type.bodyBold, fontSize: 16 },
  title: {
    ...type.title,
    fontFamily: type.bodyBold.fontFamily,
    flex: 1,
    marginLeft: 14,
  },
  actions: { flexDirection: 'row', gap: 8 },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
  },
});
