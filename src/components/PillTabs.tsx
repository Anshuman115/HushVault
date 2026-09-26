import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, type } from '../theme';

export function PillTabs({
  tabs,
  selected,
  onChange,
}: {
  tabs: { key: string; label: string }[];
  selected: string;
  onChange: (key: string) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.wrap}>
      {tabs.map(tab => {
        const active = selected === tab.key;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(tab.key)}
            style={[styles.tab, active && styles.active]}
          >
            <Text style={[styles.label, active && styles.activeLabel]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.paperWarm,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  active: { backgroundColor: colors.paper },
  label: { ...type.dataBold, color: colors.muted },
  activeLabel: { color: colors.textDark },
});
