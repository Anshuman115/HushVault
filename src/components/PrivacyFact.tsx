import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, type } from '../theme';

export function PrivacyFact({
  icon,
  label,
  detail,
  dark = false,
}: {
  icon: React.ReactNode;
  label: string;
  detail?: string;
  dark?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={[styles.icon, dark && styles.iconDark]}>{icon}</View>
      <View style={styles.copy}>
        <Text style={[styles.label, dark && styles.darkText]}>{label}</Text>
        {detail ? (
          <Text style={[styles.detail, dark && styles.darkMuted]}>
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.sm,
  },
  icon: { width: 28, alignItems: 'center' },
  iconDark: {},
  copy: { flex: 1 },
  label: { ...type.body, color: colors.textDark },
  detail: { ...type.data, color: colors.muted, marginTop: 2 },
  darkText: { color: colors.ivory },
  darkMuted: { color: colors.sage },
});
