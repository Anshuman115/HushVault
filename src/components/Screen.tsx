import React, { PropsWithChildren } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, type } from '../theme';
import { BrandMark } from './BrandMark';

export function Screen({
  children,
  title,
  subtitle,
  headerRight,
  scroll = true,
  dark = false,
}: PropsWithChildren<{
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  scroll?: boolean;
  dark?: boolean;
}>) {
  const insets = useSafeAreaInsets();
  const body = (
    <View
      style={[
        styles.content,
        {
          paddingTop: 16 + insets.top,
          paddingBottom: spacing.xl + insets.bottom,
        },
        dark && styles.contentDark,
      ]}
    >
      <View style={styles.masthead}>
        <View style={styles.lockup}>
          <BrandMark size="compact" tone={dark ? 'dark' : 'light'} />
          <Text
            style={[
              styles.wordmark,
              { color: dark ? colors.ivory : colors.textDark },
            ]}
          >
            HushVault
          </Text>
        </View>
        {headerRight ? <View>{headerRight}</View> : null}
      </View>
      {title ? (
        <View style={styles.headBlock}>
          <Text
            style={[
              styles.title,
              { color: dark ? colors.ivory : colors.textDark },
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.subtitle,
                { color: dark ? colors.sage : colors.muted },
              ]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
  const surface = scroll ? (
    <ScrollView
      style={[styles.root, dark && styles.rootDark]}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {body}
    </ScrollView>
  ) : (
    <View style={[styles.root, dark && styles.rootDark]}>{body}</View>
  );
  return (
    <>
      {dark ? (
        <StatusBar barStyle="light-content" backgroundColor={colors.forest} />
      ) : null}
      {surface}
    </>
  );
}

export function ArchiveLabel({
  children,
  dark = false,
}: PropsWithChildren<{ dark?: boolean }>) {
  return (
    <Text style={[styles.label, { color: dark ? colors.sage : colors.muted }]}>
      {children}
    </Text>
  );
}

export function Rule({ dark = false }: { dark?: boolean }) {
  return (
    <View
      style={[
        styles.rule,
        { backgroundColor: dark ? colors.forestSoft : colors.border },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ivory },
  rootDark: { backgroundColor: colors.forest },
  scrollContent: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: spacing.xl,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  contentDark: {},
  masthead: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  wordmark: { ...type.bodyBold, fontSize: 16 },
  headBlock: { marginBottom: spacing.md },
  title: { ...type.display, fontSize: 28 },
  subtitle: { ...type.body, marginTop: spacing.sm },
  label: {
    ...type.label,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
    marginTop: spacing.lg,
  },
  rule: { height: 1, marginVertical: spacing.md },
});

export const screenStyles = styles;
