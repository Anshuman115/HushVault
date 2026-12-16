import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, Pressable, StyleSheet, Text } from 'react-native';
import { BackButton } from '../components/BackButton';
import { LegacyButton as Button } from '../components/LegacyButton';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import { RecoveryForm } from '../components/RecoveryForm';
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

  // The account stays connected only while its vault is being opened.
  const back = () =>
    attempt(async () => {
      if (space) await disconnectSpace(space.key);
      onBack();
    });

  // Hardware Back must disconnect the account too, not leave the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        back();
        return true;
      },
    );
    return () => subscription.remove();
  });

  return (
    <Screen
      scroll
      title="Open existing vault"
      subtitle="Get your vault back on this phone."
      headerRight={<BackButton onPress={back} />}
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
            <RecoveryForm
              tone="paper"
              onSubmit={async (recoveryKey, newPassword) =>
                onOpened(
                  await openExistingVaultWithRecovery(
                    configs,
                    recoveryKey,
                    newPassword,
                  ),
                )
              }
            >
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
            </RecoveryForm>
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
  copy: { ...type.body, color: colors.textDark, marginBottom: spacing.md },
  error: { ...type.data, color: colors.danger, marginBottom: spacing.sm },
  link: {
    ...type.data,
    color: colors.brand,
    marginTop: spacing.md,
    textAlign: 'center',
  },
});
