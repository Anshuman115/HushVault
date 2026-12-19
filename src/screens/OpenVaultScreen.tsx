import React, { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { FormError } from '../components/FormError';
import { ListRow } from '../components/ListRow';
import { ListSection } from '../components/ListSection';
import { PasswordField } from '../components/PasswordField';
import { BucketForm } from '../components/BucketForm';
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
  connectR2,
  connectS3,
  disconnectSpace,
  findVaults,
  StorageSpace,
} from '../platform/cloudVault';
import { Colors, space, typography } from '../theme';
import { errorText } from '../domain/errorText';

const providers = [
  { value: 'google', label: 'Google Drive' },
  { value: 'r2', label: 'Cloudflare R2' },
  { value: 's3', label: 'S3-compatible' },
] as const;

const unlockMethods = [
  { value: 'password', label: 'Password' },
  { value: 'recovery', label: 'Recovery key' },
] as const;

/** First run on a new phone: connect the storage that holds the vault, then unlock it. */
export function OpenVaultScreen({
  onBack,
  onOpened,
}: {
  onBack: () => void;
  onOpened: (session: VaultSession) => void;
}) {
  const styles = useStyles(makeStyles);
  const [provider, setProvider] = useState<'google' | 'r2' | 's3'>('google');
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
      setError(errorText(caught, 'Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function readVaultsFrom(connected: StorageSpace) {
    let found: VaultConfig[];
    try {
      found = (await findVaults(connected.key)).map(
        text => JSON.parse(text) as VaultConfig,
      );
      if (!found.length) throw new Error('No HushVault vault in this account');
    } catch (caught) {
      await disconnectSpace(connected.key);
      throw caught;
    }
    setAccount(connected);
    setConfigs(found);
  }

  const connect = () =>
    attempt(async () => {
      // A cancelled sign-in resolves null and changes nothing.
      const connected = await connectGoogleDrive();
      if (connected) await readVaultsFrom(connected);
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
      <ListSection title="Storage">
        {account ? (
          <ListRow title={account.label} secondary="Connected" />
        ) : (
          <View style={styles.step}>
            <SegmentedControl
              options={[...providers]}
              value={provider}
              onChange={next => {
                setProvider(next);
                setError('');
              }}
            />
            {provider === 'r2' ? (
              <BucketForm
                provider="r2"
                submitLabel="Connect Cloudflare R2"
                onSubmit={async values =>
                  readVaultsFrom(await connectR2(values))
                }
              />
            ) : provider === 's3' ? (
              <BucketForm
                provider="s3"
                submitLabel="Connect S3-compatible storage"
                onSubmit={async values =>
                  readVaultsFrom(await connectS3(values))
                }
              />
            ) : (
              <>
                <Text style={styles.copy}>
                  Connect the Google account that holds your vault.
                </Text>
                {error ? <FormError text={error} /> : null}
                <Button
                  label="Connect Google Drive"
                  loading={busy}
                  onPress={connect}
                />
              </>
            )}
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
