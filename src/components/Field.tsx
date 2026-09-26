import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from './Icon';
import { colors, radius, spacing, type } from '../theme';

type Props = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'url';
  multiline?: boolean;
  hint?: string;
  tone?: 'paper' | 'dark';
};

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  autoCapitalize = 'none',
  keyboardType,
  multiline,
  hint,
  tone = 'paper',
}: Props) {
  const onPaper = tone === 'paper';
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text
        style={[styles.label, onPaper ? styles.labelInk : styles.labelDark]}
      >
        {label}
      </Text>
      <View style={styles.inputWrap}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={onPaper ? colors.muted : colors.sage}
          secureTextEntry={secureTextEntry && !revealed}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          keyboardType={keyboardType}
          multiline={multiline}
          style={[
            styles.input,
            onPaper ? styles.inputPaper : styles.inputDark,
            multiline && styles.multiline,
            secureTextEntry && styles.secretInput,
          ]}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed(nextRevealed => !nextRevealed)}
            style={styles.reveal}
          >
            <Icon
              name={revealed ? 'eyeOff' : 'eye'}
              size={18}
              color={onPaper ? colors.brand : colors.sage}
            />
          </Pressable>
        ) : null}
      </View>
      {hint ? (
        <Text style={[styles.hint, onPaper ? styles.hintInk : styles.hintDark]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  inputWrap: { position: 'relative' },
  label: {
    ...type.label,
    fontSize: 10,
    marginBottom: 7,
  },
  labelInk: { color: colors.inkSoft },
  labelDark: { color: colors.sage },
  input: {
    minHeight: 50,
    ...type.title,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
  },
  secretInput: { paddingRight: 52 },
  inputPaper: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.folderDeep,
    color: colors.ink,
  },
  inputDark: {
    backgroundColor: colors.forestSoft,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    color: colors.ivory,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  reveal: {
    position: 'absolute',
    right: 4,
    top: 1,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    ...type.data,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  hintInk: { color: colors.inkSoft },
  hintDark: { color: colors.sage },
});
