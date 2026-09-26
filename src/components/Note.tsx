import React, { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';

type Tone = 'info' | 'warning' | 'danger' | 'success';

export function Note({
  children,
  title,
  tone = 'info',
  icon,
}: PropsWithChildren<{ title?: string; tone?: Tone; icon?: ReactNode }>) {
  return (
    <View style={[styles.wrap, tones[tone].wrap]}>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <View style={styles.copy}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={[styles.body, tones[tone].body]}>{children}</Text>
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

const tones: Record<Tone, { wrap: object; body: object }> = {
  info: {
    wrap: { backgroundColor: colors.sageSoft, borderColor: colors.border },
    body: { color: colors.muted },
  },
  warning: {
    wrap: { backgroundColor: '#f8f1e2', borderColor: '#ead7b5' },
    body: { color: '#785b2e' },
  },
  danger: {
    wrap: { backgroundColor: '#f8e8e6', borderColor: '#e9c1bd' },
    body: { color: '#7f4140' },
  },
  success: {
    wrap: { backgroundColor: '#e7f1e8', borderColor: '#bfd8c2' },
    body: { color: '#3f6d4a' },
  },
};
