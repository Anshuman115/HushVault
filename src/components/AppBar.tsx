import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './IconButton';
import { useStyles } from './useTheme';
import { Colors, size, space, typography } from '../theme';

type Props = {
  title?: string;
  /** Replaces the title, for a search field. */
  field?: React.ReactNode;
  onBack?: () => void;
  trailing?: React.ReactNode;
};

export function AppBar({ title, field, onBack, trailing }: Props) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        { height: size.appBar + insets.top, paddingTop: insets.top },
        !onBack && styles.noBack,
      ]}
    >
      {onBack ? <IconButton icon="back" label="Back" onPress={onBack} /> : null}
      {field ?? (
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
      )}
      {trailing}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.xs,
      backgroundColor: c.background,
    },
    noBack: { paddingLeft: space.md },
    title: {
      ...typography.title,
      color: c.text,
      flex: 1,
      marginLeft: space.xs,
    },
  });
