import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import type { VaultConfig } from '../crypto/vault';
import {
  openExistingVault,
  openExistingVaultWithRecovery,
  VaultSession,
} from '../domain/vaultSession';
import {
  connectGoogleDrive,
  disconnectSpace,
  findVaults,
  StorageSpace,
} from '../platform/cloudVault';
import { colors, spacing, type } from '../theme';

/** First run on a new phone: connect the account that holds the vault, then unlock it. */
export function OpenVaultScreen({
  onBack,
  onOpened,
}: {
  onBack: () => void;
  onOpened: (session: VaultSession) => void;
}) {
  const [space, setSpace] = useState<StorageSpace | null>(null);
  const [configs, setConfigs] = useState<VaultConfig[]>([]);
  const [recovering, setRecovering] = useState(false);
  const [password, setPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }

  const connect = () =>
    attempt(async () => {
      // A cancelled sign-in resolves null and changes nothing.
      let connected: StorageSpace | null;
      try {
        connected = await connectGoogleDrive();
      } catch (caught) {
        Alert.alert(
          'Could not connect',
          caught instanceof Error ? caught.message : 'Try again.',
        );
        return;
      }
      if (!connected) return;
      let found: VaultConfig[];
      try {
        found = (await findVaults(connected.key)).map(
          text => JSON.parse(text) as VaultConfig,
        );
        if (!found.length)
          throw new Error('No HushVault vault in this account');
      } catch (caught) {
        await disconnectSpace(connected.key);
        throw caught;
      }
      setSpace(connected);
      setConfigs(found);
    });

  const recover = () =>
    attempt(async () => {
      if (newPassword.length < 10)
        throw new Error('Choose a new password with at least 10 characters');
      if (newPassword !== confirmation)
        throw new Error('New passwords do not match');
      onOpened(
        await openExistingVaultWithRecovery(configs, recoveryKey, newPassword),
      );
    });

  // The account stays connected only while its vault is being opened.
  const back = () =>
    attempt(async () => {
      if (space) await disconnectSpace(space.key);
      onBack();
    });

  return (
    <Screen
      scroll
      title="Open existing vault"
      subtitle="Get your vault back on this phone."
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={back}
          style={styles.back}
        >
          <Icon name="back" size={18} color={colors.textDark} />
        </Pressable>
      }
    >
      <SurfaceCard>
        {!space ? (
          <>
            <ArchiveLabel>Storage account</ArchiveLabel>
            <Text style={styles.copy}>
              Connect one Google Drive account that holds your vault.
            </Text>
            {error ? <ErrorText text={error} /> : null}
            <Button
              label="Connect Google Drive"
              loading={busy}
              onPress={connect}
              icon={<Icon name="plus" size={18} color={colors.white} />}
            />
          </>
        ) : recovering ? (
          <>
            <ArchiveLabel>{space.label}</ArchiveLabel>
            <Field
              label="Recovery key"
              value={recoveryKey}
              onChangeText={setRecoveryKey}
              placeholder="Paste your offline recovery key"
              multiline
            />
            <Field
              label="New vault password"
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Create a new password"
              secureTextEntry
            />
            <Field
              label="Confirm new password"
              value={confirmation}
              onChangeText={setConfirmation}
              placeholder="Repeat the new password"
              secureTextEntry
            />
            {error ? <ErrorText text={error} /> : null}
            <Button label="Recover vault" loading={busy} onPress={recover} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Use password instead"
              onPress={() => {
                setRecovering(false);
                setError('');
              }}
            >
              <Text style={styles.link}>Use password instead</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ArchiveLabel>{space.label}</ArchiveLabel>
            <Field
              label="Vault password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              secureTextEntry
            />
            {error ? <ErrorText text={error} /> : null}
            <Button
              label="Unlock"
              loading={busy}
              onPress={() =>
                attempt(async () =>
                  onOpened(await openExistingVault(configs, password)),
                )
              }
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Use recovery key instead"
              onPress={() => {
                setRecovering(true);
                setError('');
              }}
            >
              <Text style={styles.link}>Use recovery key instead</Text>
            </Pressable>
          </>
        )}
      </SurfaceCard>
    </Screen>
  );
}

function ErrorText({ text }: { text: string }) {
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {text}
    </Text>
  );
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
  error: { ...type.data, color: colors.danger, marginBottom: spacing.sm },
  link: {
    ...type.data,
    color: colors.brand,
    marginTop: spacing.md,
    textAlign: 'center',
  },
});
