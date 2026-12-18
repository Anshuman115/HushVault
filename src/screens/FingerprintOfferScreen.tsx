import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/Button';
import { useToast } from '../components/Toast';
import { useStyles } from '../components/useTheme';
import { enableBiometricUnlock } from '../domain/vaultSession';
import { errorText } from '../domain/errorText';
import { Colors, space, typography } from '../theme';

/** Shown once, before Home, after a vault is created, opened or recovered on a phone that supports fingerprints. */
export function FingerprintOfferScreen({
  vaultKey,
  onDone,
}: {
  vaultKey: Uint8Array;
  onDone: () => void;
}) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function turnOn() {
    setBusy(true);
    try {
      // False when the user dismissed the system prompt: stay here so they can try again or skip.
      if (await enableBiometricUnlock(vaultKey)) {
        onDone();
        return;
      }
    } catch (error) {
      toast(errorText(error, 'Set up a screen lock on this device first.'));
    }
    setBusy(false);
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <View style={styles.column}>
        <BrandMark />
        <Text accessibilityRole="header" style={styles.title}>
          Unlock with fingerprint?
        </Text>
        <Text style={styles.copy}>
          Open HushVault with your fingerprint instead of typing the password.
        </Text>
        <Button label="Turn on" loading={busy} onPress={turnOn} />
        <Button
          label="Not now"
          variant="text"
          disabled={busy}
          onPress={onDone}
        />
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    content: { flexGrow: 1, justifyContent: 'center' },
    column: { padding: space.lg, gap: space.lg },
    title: { ...typography.title, color: c.text },
    copy: { ...typography.body, color: c.textMuted },
  });
