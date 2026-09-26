import React, { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, elevation, radius, spacing } from '../theme';

export function SurfaceCard({
  children,
  tone = 'light',
  padded = true,
}: PropsWithChildren<{ tone?: 'light' | 'dark' | 'plain'; padded?: boolean }>) {
  return (
    <View
      style={[
        styles.base,
        padded && styles.padded,
        tone === 'dark' && styles.dark,
        tone === 'plain' && styles.plain,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.paper,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...elevation.plate,
  },
  padded: { padding: spacing.md },
  dark: { backgroundColor: colors.forest, borderColor: colors.forestSoft },
  plain: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
});
