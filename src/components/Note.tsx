import React, { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';

export function Note({
  children,
  title,
  icon,
}: PropsWithChildren<{ title?: string; icon?: ReactNode }>) {
  return (
    <View style={styles.wrap}>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <View style={styles.copy}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={styles.body}>{children}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.sageSoft,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  icon: { paddingTop: 1 },
  copy: { flex: 1 },
  title: {
    ...type.label,
    color: colors.textDark,
    fontSize: 10,
    marginBottom: 5,
  },
  body: { ...type.data, color: colors.muted },
});
