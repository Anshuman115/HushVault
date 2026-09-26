import React, { PropsWithChildren } from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors, elevation, radius, spacing, type } from '../theme';

export function Folder({
  children,
  tab,
  code,
  style,
}: PropsWithChildren<{ tab?: string; code?: string; style?: ViewStyle }>) {
  return (
    <View style={[styles.wrap, style]}>
      {tab ? (
        <View style={styles.tab}>
          <Text style={styles.tabText}>{tab}</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        {code ? (
          <View style={styles.codeRow}>
            <Text style={styles.code}>{code}</Text>
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: spacing.lg,
  },
  tab: {
    alignSelf: 'flex-start',
    backgroundColor: colors.folderDeep,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginLeft: 0,
  },
  tabText: {
    ...type.label,
    color: colors.ink,
    fontSize: 9.5,
    letterSpacing: 1.4,
  },
  body: {
    backgroundColor: colors.folder,
    borderTopLeftRadius: 0,
    borderTopRightRadius: radius.lg,
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
    padding: spacing.md + 2,
    ...elevation.folder,
  },
  codeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(43,33,20,0.22)',
    paddingBottom: 10,
    marginBottom: 14,
  },
  code: {
    ...type.data,
    color: colors.inkSoft,
    fontSize: 10.5,
    letterSpacing: 1.2,
  },
});
