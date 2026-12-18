import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { useStyles } from './useTheme';
import { Colors, size, space, typography } from '../theme';

type Props = {
  /** The title, such as "3 selected · 245 MB". */
  title: string;
  onClear: () => void;
  onSelectAll: () => void;
};

/** Replaces the app bar while items are selected. */
export function SelectionBar({ title, onClear, onSelectAll }: Props) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        { height: size.appBar + insets.top, paddingTop: insets.top },
      ]}
    >
      <IconButton icon="close" label="Clear selection" onPress={onClear} />
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Button variant="text" label="Select all" onPress={onSelectAll} />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.xs,
      backgroundColor: c.accentSoft,
    },
    title: {
      ...typography.title,
      color: c.text,
      flex: 1,
      marginLeft: space.xs,
    },
  });
