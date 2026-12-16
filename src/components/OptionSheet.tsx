import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from './Sheet';
import { useStyles, useTheme } from './useTheme';
import { Colors, size, space, typography } from '../theme';

type Props<T extends string | number> = {
  visible: boolean;
  title: string;
  options: { value: T; label: string }[];
  value: T;
  onSelect: (value: T) => void;
  onClose: () => void;
};

/** A picker: choosing an option reports it and closes the sheet. */
export function OptionSheet<T extends string | number>({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
}: Props<T>) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => {
              onSelect(option.value);
              onClose();
            }}
            android_ripple={{ color: colors.ripple }}
            style={styles.option}
          >
            <View style={[styles.radio, selected && styles.radioSelected]}>
              {selected ? <View style={styles.dot} /> : null}
            </View>
            <Text style={styles.label}>{option.label}</Text>
          </Pressable>
        );
      })}
    </Sheet>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    title: {
      ...typography.title,
      color: c.text,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
    },
    option: {
      minHeight: size.rowOneLine,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.lg,
      paddingHorizontal: space.lg,
    },
    radio: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: c.outline,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioSelected: { borderColor: c.accent },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: c.accent,
    },
    label: { ...typography.body, color: c.text },
  });
