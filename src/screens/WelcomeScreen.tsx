import React, { useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { PasswordField } from '../components/PasswordField';
import { ScrollPage } from '../components/ScrollPage';
import { useStyles } from '../components/useTheme';
import { newPasswordError } from '../domain/newPassword';
import { Colors, space, typography } from '../theme';

type Props = {
  onOpenExisting: () => void;
  onCreate: (password: string) => Promise<void>;
};

export function WelcomeScreen({ onOpenExisting, onCreate }: Props) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [creating, setCreating] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [confirmationError, setConfirmationError] = useState('');

  // Back leaves the Create form before it leaves the app.
  useEffect(() => {
    if (!creating) return undefined;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        setCreating(false);
        return true;
      },
    );
    return () => subscription.remove();
  }, [creating]);

  function clearErrors() {
    setPasswordError('');
    setConfirmationError('');
  }

  async function submit() {
    clearErrors();
    const problem = newPasswordError(password, confirmation);
    if (problem) {
      (problem.field === 'password' ? setPasswordError : setConfirmationError)(
        problem.message,
      );
      return;
    }
    setBusy(true);
    try {
      await onCreate(password);
    } catch (caughtError) {
      setConfirmationError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (creating) {
    return (
      <ScrollPage title="Create vault" onBack={() => setCreating(false)}>
        <View style={styles.form}>
          <PasswordField
            label="Password"
            value={password}
            onChangeText={value => {
              setPassword(value);
              clearErrors();
            }}
            placeholder="At least 10 characters"
            error={passwordError}
          />
          <PasswordField
            label="Confirm password"
            value={confirmation}
            onChangeText={value => {
              setConfirmation(value);
              clearErrors();
            }}
            placeholder="Repeat your password"
            error={confirmationError}
          />
          <Button label="Create vault" loading={busy} onPress={submit} />
          <Text style={styles.note}>
            There is no password reset. Keep your password somewhere safe.
          </Text>
        </View>
      </ScrollPage>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.intro,
        { paddingTop: insets.top, paddingBottom: insets.bottom + space.xl },
      ]}
    >
      <View style={styles.hero}>
        <BrandMark />
        <Text accessibilityRole="header" style={styles.name}>
          HushVault
        </Text>
        <Text style={styles.tagline}>
          A private, locked home for your photos and videos.
        </Text>
      </View>
      <View style={styles.actions}>
        <Button label="Create vault" onPress={() => setCreating(true)} />
        <Button
          label="Open existing vault"
          variant="tonal"
          onPress={onOpenExisting}
        />
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    intro: { flexGrow: 1, paddingHorizontal: space.lg },
    hero: { flex: 1, justifyContent: 'center', gap: space.sm },
    name: { ...typography.title, color: c.text, marginTop: space.sm },
    tagline: { ...typography.body, color: c.textMuted },
    actions: { gap: space.sm },
    form: {
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      gap: space.lg,
    },
    note: { ...typography.bodySmall, color: c.textMuted },
  });
