import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { ScrollPage } from '../components/ScrollPage';
import { TextField } from '../components/TextField';
import { useStyles } from '../components/useTheme';
import { formatRecoveryKey, parseRecoveryKey } from '../crypto/recovery';
import { saveRecoveryKeyToFile } from '../platform/recoveryKeyExport';
import { Colors, radii, space, typography } from '../theme';

/** The last step of creating a vault. The key is shown here once. */
export function RecoveryKeyScreen({
  recoveryKey,
  onDone,
}: {
  recoveryKey: string;
  onDone: () => Promise<void>;
}) {
  const styles = useStyles(makeStyles);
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
    <ScrollPage title="Save your recovery key">
      <View style={styles.body}>
        <Text style={styles.copy}>
          If you forget your password, this key is the only way back into your
          vault.
        </Text>
        <View style={styles.keyGroup}>
          <View style={styles.keyBlock}>
            <Text
              selectable
              accessibilityLabel="Recovery key"
              style={styles.key}
            >
              {inRows(recoveryKey)}
            </Text>
          </View>
          <Text style={styles.hint}>
            HushVault cannot recover it and shows it only once. Keep it in a
            password manager or write it down.
          </Text>
        </View>
        <Button
          label="Save as text file"
          loading={saving}
          onPress={saveKeyToFile}
        />
        <TextField
          label="Confirm saved key"
          value={confirmation}
          onChangeText={setConfirmation}
          placeholder="Type the recovery key again"
          multiline
          numberOfLines={3}
        />
        <Button
          label="Continue"
          disabled={!matchesKey(recoveryKey, confirmation)}
          loading={busy}
          onPress={finish}
        />
      </View>
    </ScrollPage>
  );
}

// Five groups to a line, so a line never breaks inside a group. Spaces are ignored when the key is parsed.
function inRows(key: string): string {
  const groups = key.match(/.{1,4}-?/g) ?? [];
  const rows: string[] = [];
  for (let i = 0; i < groups.length; i += 5)
    rows.push(groups.slice(i, i + 5).join(''));
  return rows.join('\n');
}

function matchesKey(key: string, confirmation: string): boolean {
  try {
    return formatRecoveryKey(parseRecoveryKey(confirmation)) === key;
  } catch {
    return false;
  }
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    body: { padding: space.lg, gap: space.lg },
    copy: { ...typography.body, color: c.text },
    keyGroup: { gap: space.sm },
    keyBlock: {
      backgroundColor: c.surface,
      borderRadius: radii.medium,
      padding: space.lg,
    },
    key: {
      ...typography.bodySmall,
      lineHeight: typography.body.lineHeight,
      color: c.text,
      fontFamily: 'monospace',
    },
    hint: { ...typography.bodySmall, color: c.textMuted },
  });
