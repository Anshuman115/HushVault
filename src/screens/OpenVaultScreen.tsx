import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { FormError } from '../components/FormError';
import { ListRow } from '../components/ListRow';
import { ListSection } from '../components/ListSection';
import { PasswordField } from '../components/PasswordField';
import { RecoveryForm } from '../components/RecoveryForm';
import { ScrollPage } from '../components/ScrollPage';
import { SegmentedControl } from '../components/SegmentedControl';
import { useStyles } from '../components/useTheme';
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
import { Colors, space, typography } from '../theme';

const unlockMethods = [
  { value: 'password', label: 'Password' },
  { value: 'recovery', label: 'Recovery key' },
] as const;

/** First run on a new phone: connect the account that holds the vault, then unlock it. */
export function OpenVaultScreen({
  onBack,
  onOpened,
}: {
  onBack: () => void;
  onOpened: (session: VaultSession) => void;
}) {
  const styles = useStyles(makeStyles);
  const [account, setAccount] = useState<StorageSpace | null>(null);
  const [configs, setConfigs] = useState<VaultConfig[]>([]);
  const [method, setMethod] = useState<'password' | 'recovery'>('password');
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
      setAccount(connected);
      setConfigs(found);
    });

  // The account stays connected only while its vault is being opened.
  const back = () =>
    attempt(async () => {
      if (account) await disconnectSpace(account.key);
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
    <ScrollPage title="Open existing vault" onBack={back}>
      <ListSection title="Google account">
        {account ? (
          <ListRow title={account.label} secondary="Connected" />
        ) : (
          <View style={styles.step}>
            <Text style={styles.copy}>
              Connect the Google account that holds your vault.
            </Text>
            {error ? <FormError text={error} /> : null}
            <Button
              label="Connect Google Drive"
              loading={busy}
              onPress={connect}
            />
          </View>
        )}
      </ListSection>
      {account ? (
        <ListSection title="Unlock">
          <View style={styles.step}>
            <SegmentedControl
              options={[...unlockMethods]}
              value={method}
              onChange={next => {
                setMethod(next);
                setError('');
              }}
            />
            {method === 'recovery' ? (
              <RecoveryForm
                onSubmit={async (recoveryKey, newPassword) =>
                  onOpened(
                    await openExistingVaultWithRecovery(
                      configs,
                      recoveryKey,
                      newPassword,
                    ),
                  )
                }
              />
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
                  onPress={() =>
                    attempt(async () =>
                      onOpened(await openExistingVault(configs, password)),
                    )
                  }
                />
              </>
            )}
          </View>
        </ListSection>
      ) : null}
    </ScrollPage>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    step: { paddingHorizontal: space.lg, gap: space.lg },
    copy: { ...typography.body, color: c.text },
  });
