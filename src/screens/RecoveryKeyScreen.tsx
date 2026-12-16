import React, { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { LegacyButton as Button } from '../components/LegacyButton';
import { Field } from '../components/Field';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import { formatRecoveryKey, parseRecoveryKey } from '../crypto/recovery';
import { saveRecoveryKeyToFile } from '../platform/recoveryKeyExport';
import { colors, spacing, type } from '../theme';

/** The last step of creating a vault. The key is shown here once. */
export function RecoveryKeyScreen({
  recoveryKey,
  onDone,
}: {
  recoveryKey: string;
  onDone: () => Promise<void>;
}) {
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  async function saveKeyToFile() {
    setSaving(true);
    try {
      if (await saveRecoveryKeyToFile(recoveryKey)) {
        Alert.alert(
          'Recovery key saved',
          'Keep the text file somewhere secure.',
        );
      }
    } catch (error) {
      Alert.alert(
        'Could not save recovery key',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function finish() {
    setBusy(true);
    try {
      await onDone();
    } catch (error) {
      Alert.alert(
        'Could not create vault',
        error instanceof Error ? error.message : 'Try again.',
      );
      setBusy(false);
    }
  }

  return (
    <Screen
      scroll
      title="Recovery key"
      subtitle="A last-resort way back into your vault."
    >
      <SurfaceCard>
        <ArchiveLabel>Keep it offline</ArchiveLabel>
        <Text style={styles.copy}>
          This key can unlock your vault if you forget the password, on this
          phone or a new one. HushVault cannot recover it for you.
        </Text>
      </SurfaceCard>

      <SurfaceCard tone="dark">
        <ArchiveLabel dark>Save this key now</ArchiveLabel>
        <Text selectable accessibilityLabel="Recovery key" style={styles.key}>
          {recoveryKey}
        </Text>
        <Text style={styles.keyHint}>
          Store it in a password manager or write it down. It will not be shown
          again.
        </Text>
        <Button
          label="Save as text file"
          variant="secondary"
          tone="dark"
          loading={saving}
          onPress={saveKeyToFile}
        />
        <Field
          label="Confirm saved key"
          value={confirmation}
          onChangeText={setConfirmation}
          placeholder="Type the recovery key again"
          multiline
          tone="dark"
        />
        <Button
          label="Continue"
          variant="secondary"
          tone="dark"
          disabled={!matchesKey(recoveryKey, confirmation)}
          loading={busy}
          onPress={finish}
        />
      </SurfaceCard>
    </Screen>
  );
}

function matchesKey(key: string, confirmation: string): boolean {
  try {
    return formatRecoveryKey(parseRecoveryKey(confirmation)) === key;
  } catch {
    return false;
  }
}

const styles = StyleSheet.create({
  copy: { ...type.body, color: colors.textDark, marginBottom: spacing.md },
  key: {
    ...type.data,
    color: colors.ivory,
    lineHeight: 24,
    letterSpacing: 0.7,
    marginBottom: spacing.md,
  },
  keyHint: { ...type.data, color: colors.sage, marginBottom: spacing.lg },
});
