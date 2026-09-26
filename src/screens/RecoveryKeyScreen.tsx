import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Note } from '../components/Note';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import {
  createRecovery,
  formatRecoveryKey,
  parseRecoveryKey,
} from '../crypto/recovery';
import { Field } from '../components/Field';
import { ScreenProps } from '../navigation/types';
import { saveRecoveryKeyToFile } from '../platform/recoveryKeyExport';
import { saveRecoveryEnvelope } from '../platform/secureConfig';
import { colors, spacing, type } from '../theme';

type PendingRecovery = {
  envelope: Parameters<typeof saveRecoveryEnvelope>[0];
  key: string;
};

export function RecoveryKeyScreen({
  navigation,
  session,
}: ScreenProps<'RecoveryKey'>) {
  const [key, setKey] = useState<string | null>(null);
  const [pendingRecovery, setPendingRecovery] =
    useState<PendingRecovery | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  async function generate() {
    setBusy(true);
    try {
      const recovery = await createRecovery(session.vaultKey);
      const formattedKey = formatRecoveryKey(recovery.secret);
      setPendingRecovery({ envelope: recovery.envelope, key: formattedKey });
      setKey(formattedKey);
      setConfirmation('');
      setConfirmed(false);
    } catch (error) {
      Alert.alert(
        'Could not create recovery key',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveKeyToFile() {
    if (!key) return;
    setSaving(true);
    try {
      await saveRecoveryKeyToFile(key);
      Alert.alert('Recovery key saved', 'Keep the text file somewhere secure.');
    } catch (error) {
      Alert.alert(
        'Could not save recovery key',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmKeySaved() {
    if (!pendingRecovery || !key) return;
    setBusy(true);
    try {
      await saveRecoveryEnvelope(pendingRecovery.envelope);
      setConfirmed(true);
    } catch (error) {
      Alert.alert(
        'Could not save recovery key',
        error instanceof Error ? error.message : 'Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      scroll
      title="Recovery key"
      subtitle="A last-resort way back into your vault."
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => navigation.goBack()}
          style={styles.back}
        >
          <Icon name="back" size={18} color={colors.textDark} />
        </Pressable>
      }
    >
      <SurfaceCard>
        <ArchiveLabel>Keep it offline</ArchiveLabel>
        <Text style={styles.copy}>
          This key can unlock your vault if you forget the password. HushVault
          cannot recover it for you.
        </Text>
        <Note tone="info">
          Generate a new key if the old one may have been exposed. The previous
          key will stop working.
        </Note>
      </SurfaceCard>

      {key ? (
        <SurfaceCard tone="dark">
          <ArchiveLabel dark>Save this key now</ArchiveLabel>
          <Text selectable accessibilityLabel="Recovery key" style={styles.key}>
            {key}
          </Text>
          <Text style={styles.keyHint}>
            Store it in a password manager or write it down. It will not be
            shown again.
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
            onChangeText={value => {
              setConfirmation(value);
              setConfirmed(false);
            }}
            placeholder="Type the recovery key again"
            multiline
            tone="dark"
          />
          <Button
            label="Confirm key saved"
            variant="secondary"
            tone="dark"
            disabled={!matchesKey(key, confirmation)}
            loading={busy}
            onPress={confirmKeySaved}
          />
          {confirmed ? (
            <Text style={styles.confirmed}>Recovery key confirmed.</Text>
          ) : null}
          <Button
            label={confirmed ? 'Hide recovery key' : 'Confirm it before hiding'}
            variant="secondary"
            tone="dark"
            disabled={!confirmed}
            onPress={() => {
              setKey(null);
              setConfirmation('');
              setPendingRecovery(null);
            }}
          />
        </SurfaceCard>
      ) : (
        <Button
          label="Generate recovery key"
          loading={busy}
          onPress={generate}
          icon={<Icon name="key" size={18} color={colors.white} />}
        />
      )}
      <Text style={styles.footer}>
        Recovery unlock always returns to your local vault. Cloud providers are
        not needed.
      </Text>
    </Screen>
  );
}

function matchesKey(key: string, confirmation: string): boolean {
  try {
    return (
      Boolean(key) && formatRecoveryKey(parseRecoveryKey(confirmation)) === key
    );
  } catch {
    return false;
  }
}

const styles = StyleSheet.create({
  back: {
    width: 48,
    height: 48,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  copy: { ...type.body, color: colors.textDark, marginBottom: spacing.md },
  key: {
    ...type.data,
    color: colors.ivory,
    lineHeight: 24,
    letterSpacing: 0.7,
    marginBottom: spacing.md,
  },
  keyHint: { ...type.data, color: colors.sage, marginBottom: spacing.lg },
  confirmed: { ...type.data, color: colors.sage, marginVertical: spacing.sm },
  footer: {
    ...type.data,
    color: colors.muted,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
});
