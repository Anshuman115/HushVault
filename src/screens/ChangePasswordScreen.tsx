import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button } from '../components/Button';
import { FormError } from '../components/FormError';
import { PasswordField } from '../components/PasswordField';
import { ScrollPage } from '../components/ScrollPage';
import { useToast } from '../components/Toast';
import { PASSWORD_NOT_ACCEPTED, type VaultConfig } from '../crypto/vault';
import { newPasswordError } from '../domain/newPassword';
import { changeVaultPassword } from '../domain/vaultSession';
import type { RootStackParamList } from '../navigation/types';
import { space } from '../theme';
import { errorText } from '../domain/errorText';

export function ChangePasswordScreen({
  navigation,
  onPasswordChanged,
}: NativeStackScreenProps<RootStackParamList, 'ChangePassword'> & {
  onPasswordChanged: (config: VaultConfig) => void;
}) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [currentError, setCurrentError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmationError, setConfirmationError] = useState('');
  const [formError, setFormError] = useState('');

  function clearErrors() {
    setCurrentError('');
    setPasswordError('');
    setConfirmationError('');
    setFormError('');
  }

  async function submit() {
    clearErrors();
    if (!current) {
      setCurrentError('Enter your current password.');
      return;
    }
    const problem = newPasswordError(password, confirmation);
    if (problem) {
      (problem.field === 'password' ? setPasswordError : setConfirmationError)(
        problem.message,
      );
      return;
    }
    setBusy(true);
    try {
      await changeVaultPassword(current, password, onPasswordChanged);
      toast('Password changed');
      navigation.goBack();
    } catch (error) {
      const message = errorText(error, 'Please try again.');
      (message === PASSWORD_NOT_ACCEPTED ? setCurrentError : setFormError)(
        message,
      );
      setBusy(false);
    }
  }

  return (
    <ScrollPage title="Change password" onBack={() => navigation.goBack()}>
      <View style={styles.form}>
        <PasswordField
          label="Current password"
          value={current}
          onChangeText={value => {
            setCurrent(value);
            clearErrors();
          }}
          placeholder="Your current password"
          error={currentError}
        />
        <PasswordField
          label="New password"
          value={password}
          onChangeText={value => {
            setPassword(value);
            clearErrors();
          }}
          placeholder="At least 10 characters"
          error={passwordError}
        />
        <PasswordField
          label="Confirm new password"
          value={confirmation}
          onChangeText={value => {
            setConfirmation(value);
            clearErrors();
          }}
          placeholder="Repeat your new password"
          error={confirmationError}
        />
        {formError ? <FormError text={formError} /> : null}
        <Button label="Change password" loading={busy} onPress={submit} />
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  form: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.lg,
  },
});
