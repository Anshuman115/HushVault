import React, { PropsWithChildren, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { LegacyButton as Button } from './LegacyButton';
import { Field } from './Field';
import { colors, spacing, type } from '../theme';

/** Recovery key, new password and confirmation. [children] follow the button, for the screen's own links. */
export function RecoveryForm({
  tone,
  onSubmit,
  children,
}: PropsWithChildren<{
  tone: 'paper' | 'dark';
  onSubmit: (recoveryKey: string, newPassword: string) => Promise<void>;
}>) {
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dark = tone === 'dark';

  async function submit() {
    setBusy(true);
    setError('');
    try {
      if (newPassword !== confirmation)
        throw new Error('New passwords do not match');
      await onSubmit(recoveryKey, newPassword);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Recovery key was not accepted.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field
        label="Recovery key"
        value={recoveryKey}
        onChangeText={setRecoveryKey}
        placeholder="Paste your offline recovery key"
        multiline
        tone={tone}
      />
      <Field
        label="New vault password"
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="Create a new password"
        secureTextEntry
        tone={tone}
      />
      <Field
        label="Confirm new password"
        value={confirmation}
        onChangeText={setConfirmation}
        placeholder="Repeat the new password"
        secureTextEntry
        tone={tone}
      />
      {error ? (
        <Text
          accessibilityRole="alert"
          style={[styles.error, dark && styles.errorDark]}
        >
          {error}
        </Text>
      ) : null}
      <Button
        label="Recover vault"
        variant={dark ? 'secondary' : 'primary'}
        loading={busy}
        onPress={submit}
      />
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  error: { ...type.data, color: colors.danger, marginBottom: spacing.sm },
  errorDark: { color: '#f0b1a8' },
});
