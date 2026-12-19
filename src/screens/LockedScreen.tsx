import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { PasswordField } from '../components/PasswordField';
import { RecoveryForm } from '../components/RecoveryForm';
import { useStyles } from '../components/useTheme';
import { Colors, space, typography } from '../theme';
import { errorText } from '../domain/errorText';

export function LockedScreen({
  onUnlock,
  onBiometric,
  onRecovery,
  biometricAvailable,
}: {
  onUnlock: (password: string) => Promise<void>;
  onBiometric: () => Promise<void>;
  onRecovery: (recoveryKey: string, newPassword: string) => Promise<void>;
  biometricAvailable: boolean;
}) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [foreground, setForeground] = useState(
    AppState.currentState === 'active',
  );
  const prompted = useRef(false);

  useEffect(() => {
    const state = AppState.addEventListener('change', next =>
      setForeground(next === 'active'),
    );
    return () => state.remove();
  }, []);

  // The fingerprint prompt cannot show while the app is in the background, so it waits for the user to return.
  useEffect(() => {
    if (!biometricAvailable || !foreground || prompted.current) return;
    prompted.current = true;
    run(onBiometric);
  });

  async function run(attempt: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await attempt();
    } catch (caughtError) {
      setError(errorText(caughtError, 'Vault could not be unlocked.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.column}>
          <BrandMark />
          <Text accessibilityRole="header" style={styles.title}>
            {recovering ? 'Recover vault' : 'Vault locked'}
          </Text>
          {recovering ? (
            <RecoveryForm onSubmit={onRecovery}>
              <Button
                label="Use password instead"
                variant="text"
                onPress={() => setRecovering(false)}
              />
            </RecoveryForm>
          ) : (
            <>
              <PasswordField
                label="Vault password"
                value={password}
                onChangeText={setPassword}
                placeholder="Enter your password"
                error={error}
              />
              <Button
                label="Unlock"
                loading={busy}
                onPress={() => run(() => onUnlock(password))}
              />
              {biometricAvailable ? (
                <Button
                  label="Use fingerprint"
                  variant="tonal"
                  onPress={() => run(onBiometric)}
                />
              ) : null}
              <Button
                label="Use recovery key"
                variant="text"
                onPress={() => setRecovering(true)}
              />
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    content: { flexGrow: 1, justifyContent: 'center' },
    column: { padding: space.lg, gap: space.lg },
    title: { ...typography.title, color: c.text },
  });
