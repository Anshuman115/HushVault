import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useStyles, useTheme } from './useTheme';
import { Colors, radii, typography } from '../theme';

type Props<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: Props<T>) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View accessibilityRole="radiogroup" style={styles.group}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            android_ripple={{ color: colors.ripple }}
            style={[
              styles.segment,
              index > 0 && styles.divided,
              selected && styles.selected,
            ]}
          >
            <Text style={[styles.label, selected && styles.labelSelected]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    group: {
      flexDirection: 'row',
      height: 40,
      borderWidth: 1,
      borderColor: c.outline,
      borderRadius: radii.medium,
      overflow: 'hidden',
    },
    segment: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    divided: { borderLeftWidth: 1, borderLeftColor: c.outline },
    selected: { backgroundColor: c.accentSoft },
    label: { ...typography.labelLarge, color: c.textMuted },
    labelSelected: { color: c.accent },
  });
