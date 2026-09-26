import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import { colors, spacing, type } from '../theme';

export function LockedScreen({
  onUnlock,
  onBiometric,
  onRecovery,
  biometricAvailable,
}: {
  onUnlock: (password: string) => Promise<void>;
  onBiometric: () => Promise<void>;
  onRecovery?: (recoveryKey: string, newPassword: string) => Promise<void>;
  biometricAvailable: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryPasswordConfirmation, setRecoveryPasswordConfirmation] =
    useState('');
  const [mode, setMode] = useState<'unlock' | 'recovery'>('unlock');
  const [passwordMode, setPasswordMode] = useState(!biometricAvailable);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function unlock() {
    setBusy(true);
    setError('');
    try {
      await onUnlock(password);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Vault could not be unlocked.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function unlockWithRecovery() {
    setBusy(true);
    setError('');
    try {
      if (!onRecovery) throw new Error('Recovery unlock is not available');
      if (recoveryPassword.length < 10)
        throw new Error('Choose a new password with at least 10 characters');
      if (recoveryPassword !== recoveryPasswordConfirmation)
        throw new Error('New passwords do not match');
      await onRecovery(recoveryKey, recoveryPassword);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Recovery key was not accepted.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.scroll,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.content}>
        <BrandMark size="large" tone="dark" />
        <Text style={styles.title}>Vault Locked</Text>
        <Text style={styles.subtitle}>Your memories are safe.</Text>
        {mode === 'recovery' ? (
          <View style={styles.form}>
            <Field
              label="Recovery key"
              value={recoveryKey}
              onChangeText={setRecoveryKey}
              placeholder="Paste your offline recovery key"
              multiline
              tone="dark"
            />
            <Field
              label="New vault password"
              value={recoveryPassword}
              onChangeText={setRecoveryPassword}
              placeholder="Create a new password"
              secureTextEntry
              tone="dark"
            />
            <Field
              label="Confirm new password"
              value={recoveryPasswordConfirmation}
              onChangeText={setRecoveryPasswordConfirmation}
              placeholder="Repeat the new password"
              secureTextEntry
              tone="dark"
            />
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
            <Button
              label="Recover vault"
              variant="secondary"
              loading={busy}
              onPress={unlockWithRecovery}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMode('unlock');
                setPasswordMode(true);
              }}
            >
              <Text style={styles.fallback}>Use password instead</Text>
            </Pressable>
          </View>
        ) : biometricAvailable && !passwordMode ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Unlock with biometrics"
              onPress={onBiometric}
              style={styles.fingerprint}
            >
              <Icon name="fingerprint" size={42} color={colors.sage} />
            </Pressable>
            <Text style={styles.hint}>Touch the sensor</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPasswordMode(true)}
            >
              <Text style={styles.fallback}>Use password instead</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.form}>
            <Field
              label="Vault password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              secureTextEntry
              tone="dark"
            />
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
            <Button
              label="Unlock"
              variant="secondary"
              loading={busy}
              onPress={unlock}
            />
            {biometricAvailable ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPasswordMode(false)}
              >
                <Text style={styles.fallback}>Use biometrics instead</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => setMode('recovery')}
            >
              <Text style={styles.fallback}>Use recovery key</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.forest },
  scroll: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  title: { ...type.display, color: colors.ivory, marginTop: 20 },
  subtitle: { ...type.body, color: colors.sage, marginTop: 5 },
  fingerprint: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 1,
    borderColor: colors.sage,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 26,
  },
  hint: { ...type.data, color: colors.ivory },
  form: { alignSelf: 'stretch', marginTop: 32 },
  error: { ...type.data, color: '#f0b1a8', marginBottom: spacing.sm },
  fallback: { ...type.data, color: colors.sage, marginTop: 18 },
});
