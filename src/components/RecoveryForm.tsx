import React, { PropsWithChildren, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { FormError } from './FormError';
import { PasswordField } from './PasswordField';
import { TextField } from './TextField';
import { newPasswordError } from '../domain/newPassword';
import { space } from '../theme';

/** Recovery key, new password and confirmation. [children] follow the button, for the screen's own links. */
export function RecoveryForm({
  onSubmit,
  children,
}: PropsWithChildren<{
  onSubmit: (recoveryKey: string, newPassword: string) => Promise<void>;
}>) {
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const problem = newPasswordError(newPassword, confirmation);
      if (problem) throw new Error(problem.message);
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
    <View style={styles.form}>
      <TextField
        label="Recovery key"
        value={recoveryKey}
        onChangeText={setRecoveryKey}
        placeholder="Paste your offline recovery key"
        multiline
        numberOfLines={3}
      />
      <PasswordField
        label="New vault password"
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="At least 10 characters"
      />
      <PasswordField
        label="Confirm new password"
        value={confirmation}
        onChangeText={setConfirmation}
        placeholder="Repeat the new password"
      />
      {error ? <FormError text={error} /> : null}
      <Button label="Recover vault" loading={busy} onPress={submit} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.lg } });
