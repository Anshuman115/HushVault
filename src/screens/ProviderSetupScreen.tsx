import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import { Note } from '../components/Note';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import { ProviderMark } from '../components/ProviderMark';
import { ScreenProps } from '../navigation/types';
import { colors, radius, spacing, type } from '../theme';
import {
  loadProviderConfig,
  saveProviderConfig,
} from '../platform/providerConfig';
import {
  connectOAuthProvider,
  disconnectProvider,
  getPendingGoogleRevoke,
  retryPendingGoogleRevoke,
} from '../auth/providerAuth';
import { prepareFolderExport } from '../platform/folderExport';
import { connectionForManualConfig } from '../providers/connectionStore';
import { configureFolderBackground } from '../providers/folderStore';
import {
  PROVIDER_DEFINITIONS,
  ProviderId,
  S3_PRESETS,
} from '../storage/providerRegistry';
import { ProviderConfig } from '../domain/providerConfig';
import { PROVIDER_CATALOG } from '../providers/catalog';

const S3_PROVIDER_IDS: ProviderId[] = [
  'amazon-s3',
  'cloudflare-r2',
  'backblaze-b2',
  'wasabi',
  'minio-custom',
];

const CONSUMER_ACTIONS: Record<string, string> = {
  'Google Drive': 'Continue with Google',
  Dropbox: 'Continue with Dropbox',
  OneDrive: 'Continue with OneDrive',
  Box: 'Continue with Box',
};

function isS3Provider(id: ProviderId): id is keyof typeof S3_PRESETS {
  return S3_PROVIDER_IDS.includes(id);
}

function providerIdForConfig(config: ProviderConfig): ProviderId | null {
  if (config.type === 'none') return 'local';
  if (config.type === 'google-drive') return 'google-drive';
  if (config.type === 'dropbox') return 'dropbox';
  if (config.type === 'onedrive') return 'onedrive';
  if (config.type === 'box') return 'box';
  if (config.type === 'encrypted-folder') return 'encrypted-folder';
  if (config.type === 'webdav') return 'webdav';
  return config.s3.preset ?? 'amazon-s3';
}

function providerIsConnected(config: ProviderConfig, id: ProviderId): boolean {
  return providerIdForConfig(config) === id && config.type !== 'none';
}

function accountLabelForConfig(config: ProviderConfig): string {
  if (config.type === 'google-drive')
    return config.googleDrive.accountLabel ?? 'Connected account';
  if (config.type === 'dropbox')
    return config.dropbox.accountLabel ?? 'Connected account';
  if (config.type === 'onedrive')
    return config.onedrive.accountLabel ?? 'Connected account';
  if (config.type === 'box')
    return config.box.accountLabel ?? 'Connected account';
  return 'Connected account';
}

export function ProviderSetupScreen({
  navigation,
}: ScreenProps<'ProviderSetup'>) {
  const { width } = useWindowDimensions();
  const wide = width >= 520;
  const [provider, setProvider] = useState<ProviderId>('local');
  const [config, setConfig] = useState<ProviderConfig>({ type: 'none' });
  const [pendingGoogleRevoke, setPendingGoogleRevoke] = useState(false);
  const [connecting, setConnecting] = useState<ProviderId | null>(null);
  const [webdavEndpoint, setWebdavEndpoint] = useState('');
  const [webdavUsername, setWebdavUsername] = useState('');
  const [webdavAppPassword, setWebdavAppPassword] = useState('');
  const [s3Endpoint, setS3Endpoint] = useState('');
  const [s3Bucket, setS3Bucket] = useState('');
  const [s3Region, setS3Region] = useState('');
  const [s3AccessKeyId, setS3AccessKeyId] = useState('');
  const [s3SecretAccessKey, setS3SecretAccessKey] = useState('');

  const consumerProviders = useMemo(
    () => PROVIDER_DEFINITIONS.filter(entry => entry.group === 'consumer'),
    [],
  );
  const advancedProviders = useMemo(
    () => PROVIDER_DEFINITIONS.filter(entry => entry.group === 'advanced'),
    [],
  );
  const upcomingProviders = useMemo(
    () =>
      PROVIDER_CATALOG.filter(
        entry =>
          !entry.available &&
          !consumerProviders.some(candidate => candidate.id === entry.id),
      ),
    [consumerProviders],
  );

  useEffect(() => {
    Promise.all([loadProviderConfig(), getPendingGoogleRevoke()])
      .then(([next, pending]) => {
        setConfig(next);
        setPendingGoogleRevoke(pending !== null);
        const active = providerIdForConfig(next);
        if (active) setProvider(active);
        if (next.type === 'webdav') {
          setWebdavEndpoint(next.webdav.endpoint);
          setWebdavUsername(next.webdav.username);
          setWebdavAppPassword(next.webdav.appPassword);
        }
        if (next.type === 's3') {
          setS3Endpoint(next.s3.endpoint);
          setS3Bucket(next.s3.bucket);
          setS3Region(next.s3.region);
          setS3AccessKeyId(next.s3.accessKeyId);
          setS3SecretAccessKey(next.s3.secretAccessKey);
        }
      })
      .catch(() => undefined);
  }, []);

  function selectProvider(id: ProviderId) {
    setProvider(id);
    if (isS3Provider(id)) {
      const preset = S3_PRESETS[id];
      setS3Endpoint(preset.endpoint);
      setS3Region(preset.region);
    }
  }

  async function connect(providerId: ProviderId) {
    if (
      providerId !== 'google-drive' &&
      providerId !== 'dropbox' &&
      providerId !== 'onedrive' &&
      providerId !== 'box'
    )
      return;
    setConnecting(providerId);
    try {
      const next = await connectOAuthProvider(providerId);
      if ('kind' in next) return;
      setConfig(next);
      setProvider(providerId);
      Alert.alert('Connected', 'Your encrypted backup is ready.');
    } catch (error) {
      Alert.alert(
        'Sign-in unavailable',
        error instanceof Error
          ? error.message
          : 'Could not connect this provider.',
      );
    } finally {
      setConnecting(null);
    }
  }

  async function disconnect() {
    try {
      await disconnectProvider();
      setConfig({ type: 'none' });
      setProvider('local');
      Alert.alert(
        'Disconnected',
        'Your local vault is unchanged. Remote files were not deleted.',
      );
    } catch (error) {
      const isLocalDisconnect =
        error instanceof Error &&
        (error as Error & { code?: unknown }).code === 'revoke-pending';
      if (isLocalDisconnect) {
        setConfig({ type: 'none' });
        setProvider('local');
        setPendingGoogleRevoke(true);
      }
      Alert.alert(
        'Could not disconnect',
        error instanceof Error ? error.message : 'Try again.',
        isLocalDisconnect
          ? [
              {
                text: 'Retry',
                onPress: () => {
                  retryRemoteRevoke().catch(() => undefined);
                },
              },
            ]
          : undefined,
      );
    }
  }

  async function retryRemoteRevoke() {
    try {
      await retryPendingGoogleRevoke();
      setPendingGoogleRevoke(false);
      Alert.alert('Remote revoke complete', 'Google Drive access was revoked.');
    } catch (error) {
      Alert.alert(
        'Retry unavailable',
        error instanceof Error ? error.message : 'Try again later.',
      );
    }
  }

  async function saveAdvanced() {
    try {
      if (provider === 'local') {
        await saveProviderConfig({ type: 'none' });
        setConfig({ type: 'none' });
      } else if (provider === 'encrypted-folder') {
        const directory = await prepareFolderExport();
        const next: ProviderConfig = {
          type: 'encrypted-folder',
          encryptedFolder: { directory },
        };
        await saveProviderConfig(next);
        const connection = await connectionForManualConfig(next);
        await configureFolderBackground(connection.id, directory);
        setConfig(next);
      } else if (provider === 'webdav') {
        if (!webdavEndpoint || !webdavUsername || !webdavAppPassword)
          return Alert.alert(
            'Missing details',
            'Add the endpoint, username, and app password.',
          );
        const next: ProviderConfig = {
          type: 'webdav',
          webdav: {
            endpoint: webdavEndpoint,
            username: webdavUsername,
            appPassword: webdavAppPassword,
          },
        };
        await saveProviderConfig(next);
        setConfig(next);
      } else if (isS3Provider(provider)) {
        if (
          !s3Endpoint ||
          !s3Bucket ||
          !s3Region ||
          !s3AccessKeyId ||
          !s3SecretAccessKey
        )
          return Alert.alert(
            'Missing details',
            'Add the endpoint, bucket, region, and credentials.',
          );
        const next: ProviderConfig = {
          type: 's3',
          s3: {
            endpoint: s3Endpoint,
            bucket: s3Bucket,
            region: s3Region,
            accessKeyId: s3AccessKeyId,
            secretAccessKey: s3SecretAccessKey,
            preset: provider,
          },
        };
        await saveProviderConfig(next);
        setConfig(next);
      } else return;
      Alert.alert(
        'Saved',
        'Use Sync now in Settings to send your encrypted backup.',
      );
    } catch (error) {
      Alert.alert(
        'Could not save',
        error instanceof Error ? error.message : 'Try again.',
      );
    }
  }

  function renderConsumerCard(entry: (typeof consumerProviders)[number]) {
    const connected = providerIsConnected(config, entry.id);
    const availability = PROVIDER_CATALOG.find(value => value.id === entry.id);
    const unavailable = availability?.available === false;
    const action =
      CONSUMER_ACTIONS[entry.label] ?? `Continue with ${entry.label}`;
    return (
      <View
        key={entry.id}
        style={[styles.providerCell, wide && styles.providerCellWide]}
      >
        <SurfaceCard padded={false}>
          <View style={styles.cardBody}>
            <View style={styles.cardHeader}>
              <ProviderMark name={entry.label} />
              <View style={styles.providerCopy}>
                <Text style={styles.providerName}>{entry.label}</Text>
                <Text style={styles.providerDescription}>
                  {entry.description}
                </Text>
              </View>
            </View>
            {connected ? (
              <>
                <Text style={styles.connectedText}>
                  {accountLabelForConfig(config)}
                </Text>
                <Button
                  label="Disconnect"
                  variant="ghost"
                  onPress={disconnect}
                />
              </>
            ) : (
              <>
                <Button
                  label={action}
                  onPress={() => connect(entry.id)}
                  disabled={connecting !== null || unavailable}
                  loading={connecting === entry.id}
                />
                {unavailable ? (
                  <Text
                    accessibilityLabel={`${entry.label} Coming soon`}
                    style={styles.comingSoon}
                  >
                    Coming soon
                  </Text>
                ) : null}
              </>
            )}
          </View>
        </SurfaceCard>
      </View>
    );
  }

  return (
    <Screen
      scroll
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
      title="Cloud Storage"
      subtitle="Back up encrypted media to storage you choose."
    >
      <View style={styles.hero}>
        <Icon name="cloud" size={28} color={colors.brand} />
        <Text style={styles.heroTitle}>Optional encrypted backup</Text>
        <Text style={styles.heroBody}>
          Only encrypted objects leave this device. Your provider cannot read
          the media.
        </Text>
      </View>

      {pendingGoogleRevoke ? (
        <SurfaceCard>
          <Text style={styles.pendingTitle}>Disconnected locally</Text>
          <Text style={styles.pendingBody}>
            Google Drive access still needs remote revocation.
          </Text>
          <Button label="Retry remote revoke" onPress={retryRemoteRevoke} />
        </SurfaceCard>
      ) : null}

      <ArchiveLabel>On this device</ArchiveLabel>
      <View style={styles.providerGrid}>
        <View style={[styles.providerCell, wide && styles.providerCellWide]}>
          <Pressable
            accessibilityRole="radio"
            accessibilityLabel="On device only"
            accessibilityState={{ selected: provider === 'local' }}
            onPress={() => selectProvider('local')}
          >
            <SurfaceCard padded={false}>
              <View style={styles.compactCard}>
                <ProviderMark name="On device only" />
                <View style={styles.providerCopy}>
                  <Text style={styles.providerName}>On device only</Text>
                  <Text style={styles.providerDescription}>
                    Nothing is sent to a provider.
                  </Text>
                </View>
                <Icon
                  name={provider === 'local' ? 'check' : 'chevron'}
                  size={18}
                  color={colors.brand}
                />
              </View>
            </SurfaceCard>
          </Pressable>
        </View>
        {PROVIDER_DEFINITIONS.filter(
          entry => entry.group === 'device' && entry.id !== 'local',
        ).map(entry => (
          <View
            key={entry.id}
            style={[styles.providerCell, wide && styles.providerCellWide]}
          >
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={entry.label}
              accessibilityState={{ selected: provider === entry.id }}
              onPress={() => selectProvider(entry.id)}
            >
              <SurfaceCard padded={false}>
                <View style={styles.compactCard}>
                  <ProviderMark name={entry.label} />
                  <View style={styles.providerCopy}>
                    <Text style={styles.providerName}>{entry.label}</Text>
                    <Text style={styles.providerDescription}>
                      {entry.description}
                    </Text>
                  </View>
                  <Icon
                    name={provider === entry.id ? 'check' : 'chevron'}
                    size={18}
                    color={colors.brand}
                  />
                </View>
              </SurfaceCard>
            </Pressable>
          </View>
        ))}
      </View>

      <ArchiveLabel>Connect an account</ArchiveLabel>
      <View style={styles.providerGrid}>
        {consumerProviders.map(renderConsumerCard)}
      </View>

      <ArchiveLabel>Advanced storage</ArchiveLabel>
      <View style={styles.providerGrid}>
        {advancedProviders.map(entry => (
          <View
            key={entry.id}
            style={[styles.providerCell, wide && styles.providerCellWide]}
          >
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={entry.label}
              accessibilityState={{ selected: provider === entry.id }}
              onPress={() => selectProvider(entry.id)}
            >
              <SurfaceCard padded={false}>
                <View style={styles.compactCard}>
                  <ProviderMark name={entry.label} />
                  <View style={styles.providerCopy}>
                    <Text style={styles.providerName}>{entry.label}</Text>
                    <Text style={styles.providerDescription}>
                      {entry.description}
                    </Text>
                  </View>
                  <Icon
                    name={provider === entry.id ? 'check' : 'chevron'}
                    size={18}
                    color={colors.brand}
                  />
                </View>
              </SurfaceCard>
            </Pressable>
          </View>
        ))}
      </View>

      <ArchiveLabel>More providers</ArchiveLabel>
      <View style={styles.providerGrid}>
        {upcomingProviders.map(entry => (
          <View
            key={entry.id}
            style={[styles.providerCell, wide && styles.providerCellWide]}
          >
            <SurfaceCard padded={false}>
              <View style={styles.compactCard}>
                <ProviderMark name={entry.label} />
                <View style={styles.providerCopy}>
                  <Text style={styles.providerName}>{entry.label}</Text>
                  <Text style={styles.providerDescription}>
                    {entry.unavailableReason ?? 'Available soon.'}
                  </Text>
                </View>
                <Text style={styles.comingSoon}>Coming soon</Text>
              </View>
            </SurfaceCard>
          </View>
        ))}
      </View>

      {provider === 'webdav' ? (
        <SurfaceCard>
          <ArchiveLabel>WebDAV connection</ArchiveLabel>
          <Field
            label="Endpoint"
            value={webdavEndpoint}
            onChangeText={setWebdavEndpoint}
            placeholder="https://storage.example/hushvault"
          />
          <Field
            label="Username"
            value={webdavUsername}
            onChangeText={setWebdavUsername}
          />
          <Field
            label="App password"
            value={webdavAppPassword}
            onChangeText={setWebdavAppPassword}
            secureTextEntry
            hint="Use HTTPS and a dedicated app password."
          />
          <Button label="Save Connection" onPress={saveAdvanced} />
        </SurfaceCard>
      ) : null}

      {provider === 'encrypted-folder' ? (
        <SurfaceCard>
          <Text style={styles.body}>
            HushVault will keep a second encrypted copy in its private app
            storage. This copy is local and does not use an online account.
          </Text>
          <Button label="Enable Encrypted Copy" onPress={saveAdvanced} />
        </SurfaceCard>
      ) : null}

      {isS3Provider(provider) ? (
        <SurfaceCard>
          <ArchiveLabel>{S3_PRESETS[provider].label} connection</ArchiveLabel>
          <Field
            label="Endpoint"
            value={s3Endpoint}
            onChangeText={setS3Endpoint}
            placeholder="https://s3.example.com"
          />
          <Field label="Bucket" value={s3Bucket} onChangeText={setS3Bucket} />
          <Field
            label="Region"
            value={s3Region}
            onChangeText={setS3Region}
            placeholder="us-east-1"
          />
          <Field
            label="Access key ID"
            value={s3AccessKeyId}
            onChangeText={setS3AccessKeyId}
          />
          <Field
            label="Secret access key"
            value={s3SecretAccessKey}
            onChangeText={setS3SecretAccessKey}
            secureTextEntry
            hint="Use a narrow bucket policy."
          />
          <Button label="Save Connection" onPress={saveAdvanced} />
        </SurfaceCard>
      ) : null}

      {provider === 'local' ? (
        <SurfaceCard>
          <Text style={styles.body}>
            Your vault stays on this device. No files are sent to a provider.
          </Text>
          <Button
            label="Keep On Device"
            variant="secondary"
            onPress={saveAdvanced}
          />
        </SurfaceCard>
      ) : null}

      <Note
        tone="info"
        icon={<Icon name="shield" size={18} color={colors.brand} />}
      >
        Providers can see object size, timing, and account metadata. They
        receive ciphertext only.
      </Note>
    </Screen>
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
  hero: {
    backgroundColor: colors.sageSoft,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  heroTitle: { ...type.title, color: colors.textDark, marginTop: spacing.sm },
  heroBody: { ...type.data, color: colors.muted, marginTop: 4 },
  pendingTitle: {
    ...type.bodyBold,
    color: colors.textDark,
    marginBottom: spacing.xs,
  },
  pendingBody: {
    ...type.data,
    color: colors.muted,
    marginBottom: spacing.md,
  },
  providerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  providerCell: { flexBasis: '100%' },
  providerCellWide: { flexBasis: '48%' },
  cardBody: { padding: spacing.md, gap: spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  compactCard: {
    minHeight: 84,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  providerCopy: { flex: 1, minWidth: 0 },
  providerName: { ...type.bodyBold, color: colors.textDark },
  providerDescription: { ...type.data, color: colors.muted, marginTop: 3 },
  comingSoon: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  connectedText: { ...type.dataBold, color: colors.success },
  body: { ...type.body, color: colors.muted, marginBottom: spacing.md },
});
