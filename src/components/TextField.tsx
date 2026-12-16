import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { useStyles, useTheme } from './useTheme';
import { Colors, radii, size, space, typography } from '../theme';

export type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  error?: string;
  trailing?: React.ReactNode;
};

export function TextField({
  label,
  error,
  trailing,
  ...input
}: TextFieldProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.box,
          focused && styles.boxFocused,
          error ? styles.boxError : null,
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          {...input}
          onFocus={event => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={event => {
            setFocused(false);
            input.onBlur?.(event);
          }}
          style={styles.input}
        />
        {trailing}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    label: {
      ...typography.label,
      color: c.textMuted,
      marginBottom: space.xs,
    },
    box: {
      minHeight: size.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.outline,
      borderRadius: radii.small,
      backgroundColor: c.surfaceRaised,
    },
    boxFocused: { borderColor: c.accent },
    boxError: { borderColor: c.danger },
    input: {
      ...typography.body,
      flex: 1,
      color: c.text,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
    },
    error: {
      ...typography.caption,
      color: c.danger,
      marginTop: space.xs,
    },
  });
