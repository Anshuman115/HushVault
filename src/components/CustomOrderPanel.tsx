import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { ListSection } from './ListSection';
import { useStyles, useTheme } from './useTheme';
import { Colors, size, space, typography } from '../theme';

type Props = {
  hint: string;
  items: { id: string; name: string }[];
  onMove: (id: string, direction: -1 | 1) => void;
  /** When given, a Done button closes the panel. */
  onDone?: () => void;
};

/** Moves items one place at a time; names are shown here because tiles carry none. */
export function CustomOrderPanel({ hint, items, onMove, onDone }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <ListSection title="Custom order">
      <Text style={styles.hint}>{hint}</Text>
      {items.map((item, index) => (
        <View key={item.id} style={styles.row}>
          <Text numberOfLines={1} style={styles.name}>
            {item.name}
          </Text>
          {(
            [
              { text: 'Up', direction: -1, edge: index === 0 },
              { text: 'Down', direction: 1, edge: index === items.length - 1 },
            ] as const
          ).map(({ text, direction, edge }) => (
            <Pressable
              key={text}
              accessibilityRole="button"
              accessibilityLabel={`Move ${item.name} ${
                direction < 0 ? 'earlier' : 'later'
              }`}
              accessibilityState={{ disabled: edge }}
              disabled={edge}
              onPress={() => onMove(item.id, direction)}
              android_ripple={{ color: colors.ripple }}
              style={[styles.move, edge && styles.disabled]}
            >
              <Text style={styles.moveText}>{text}</Text>
            </Pressable>
          ))}
        </View>
      ))}
      {onDone ? (
        <View style={styles.done}>
          <Button variant="text" label="Done" onPress={onDone} />
        </View>
      ) : null}
    </ListSection>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    hint: {
      ...typography.bodySmall,
      color: c.textMuted,
      paddingHorizontal: space.lg,
      paddingBottom: space.sm,
    },
    row: {
      minHeight: size.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: space.lg,
      paddingRight: space.xs,
    },
    name: { ...typography.body, color: c.text, flex: 1 },
    move: {
      minWidth: size.touchTarget,
      minHeight: size.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
    },
    moveText: { ...typography.labelLarge, color: c.accent },
    disabled: { opacity: 0.4 },
    done: { alignItems: 'flex-end', paddingHorizontal: space.xs },
  });
