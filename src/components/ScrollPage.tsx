import React, { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar } from './AppBar';
import { useStyles } from './useTheme';
import { Colors, space } from '../theme';

type Props = PropsWithChildren<{
  title: string;
  onBack?: () => void;
  trailing?: React.ReactNode;
}>;

/** An app bar over a scrolling body that stays clear of the gesture bar. */
export function ScrollPage({ title, onBack, trailing, children }: Props) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <AppBar title={title} onBack={onBack} trailing={trailing} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
  });
