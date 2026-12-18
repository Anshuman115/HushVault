import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Icon } from './Icon';
import { useTheme, useStyles } from './useTheme';
import { Colors, size, space, typography } from '../theme';

type Props = {
  title: string;
  secondary?: string;
  /** Icon or spinner before the title. */
  leading?: React.ReactNode;
  destructive?: boolean;
  /** The row cannot be pressed and is dimmed. */
  disabled?: boolean;
  value?: string;
  chevron?: boolean;
  toggle?: {
    value: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
  };
  onPress?: () => void;
};

export function ListRow({
  title,
  secondary,
  leading,
  destructive,
  disabled,
  value,
  chevron,
  toggle,
  onPress,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const body = (
    <>
      {leading}
      <View style={styles.copy}>
        <Text
          style={[
            styles.title,
            destructive && styles.destructive,
            (toggle?.disabled || disabled) && styles.faint,
          ]}
        >
          {title}
        </Text>
        {secondary ? <Text style={styles.secondary}>{secondary}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      {chevron ? (
        <Icon name="chevron" size={size.icon} color={colors.textFaint} />
      ) : null}
      {toggle ? (
        <Switch
          value={toggle.value}
          onValueChange={toggle.onChange}
          disabled={toggle.disabled}
          trackColor={{ false: colors.outline, true: colors.accent }}
          thumbColor={toggle.value ? colors.onAccent : colors.surfaceRaised}
        />
      ) : null}
    </>
  );
  const rowStyle = [styles.row, secondary ? styles.twoLine : styles.oneLine];
  if (toggle) {
    return (
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityState={{
          checked: toggle.value,
          disabled: Boolean(toggle.disabled),
        }}
        disabled={toggle.disabled}
        onPress={() => toggle.onChange(!toggle.value)}
        android_ripple={{ color: colors.ripple }}
        style={rowStyle}
      >
        {body}
      </Pressable>
    );
  }
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={onPress}
        android_ripple={{ color: colors.ripple }}
        style={rowStyle}
      >
        {body}
      </Pressable>
    );
  }
  return <View style={rowStyle}>{body}</View>;
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      gap: space.lg,
    },
    oneLine: { minHeight: size.rowOneLine },
    twoLine: { minHeight: size.rowTwoLine },
    copy: { flex: 1 },
    title: { ...typography.body, color: c.text },
    faint: { color: c.textFaint },
    destructive: { color: c.danger },
    secondary: { ...typography.bodySmall, color: c.textMuted },
    value: { ...typography.bodySmall, color: c.textMuted },
  });
