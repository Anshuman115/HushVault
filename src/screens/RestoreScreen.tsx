import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Note } from '../components/Note';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import { RestoreSession } from '../backup/restoreSession';
import { decodeSnapshot } from '../backup/format';
import { readManifest } from '../repositories/manifestRepository';
import { ScreenProps } from '../navigation/types';
import { configuredProviderForSync } from '../storage/providerRuntime';
import { colors, spacing, type } from '../theme';

export function RestoreScreen({ navigation, session }: ScreenProps<'Restore'>) {
  const [snapshots, setSnapshots] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const resolved = await configuredProviderForSync();
      if (!resolved) {
        setStatus(
          'Connect the provider that contains your encrypted snapshots.',
        );
        return;
      }
      const keys = await resolved.provider.list();
      setSnapshots(
        keys.filter(
          key => key.includes('/snapshots/') && key.endsWith('.json'),
        ),
      );
      setStatus('');
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not read backup history.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  async function stageSnapshot(key: string) {
    setSelected(key);
    setStatus('');
    try {
      const resolved = await configuredProviderForSync();
      if (!resolved) throw new Error('No backup provider configured');
      const snapshot = await decodeSnapshot(
        await resolved.provider.download(key),
      );
      const manifest = await readManifest(snapshot.manifest, session.vaultKey);
      const restore = new RestoreSession();
      await restore.addSource({
        id: key,
        vaultId: snapshot.vaultId,
        revisions: manifest.items.map(item => ({
          vaultId: snapshot.vaultId,
          itemId: item.id,
          revisionId:
            (item as typeof item & { revisionId?: string }).revisionId ??
            item.id,
          digest: item.digest,
          sourceId: key,
        })),
      });
      const staged = await restore.commit(false);
      setStatus(
        `Staged ${staged.revisions.length} encrypted item${
          staged.revisions.length === 1 ? '' : 's'
        } from this snapshot.`,
      );
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Snapshot could not be verified.',
      );
    }
  }

  return (
    <Screen
      scroll
      title="Restore history"
      subtitle="Inspect an encrypted snapshot before any vault activation."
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
      <Note
        title="Safe restore boundary"
        icon={<Icon name="shield" size={20} color={colors.brand} />}
      >
        HushVault never overwrites an active vault. A verified snapshot must be
        committed into a new empty vault.
      </Note>
      <ArchiveLabel>Encrypted snapshots</ArchiveLabel>
      {loading ? (
        <Text style={styles.detail}>Reading provider history...</Text>
      ) : snapshots.length === 0 ? (
        <SurfaceCard>
          <Text style={styles.detail}>No historical snapshots were found.</Text>
        </SurfaceCard>
      ) : (
        snapshots.map(key => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === key }}
            onPress={() => {
              stageSnapshot(key).catch(() => undefined);
            }}
          >
            <SurfaceCard>
              <View style={styles.row}>
                <Icon name="cloud" size={20} color={colors.brand} />
                <View style={styles.copy}>
                  <Text numberOfLines={1} style={styles.title}>
                    {key.split('/').pop()}
                  </Text>
                  <Text style={styles.detail}>
                    Tap to verify and stage this snapshot
                  </Text>
                </View>
                <Icon
                  name={selected === key ? 'check' : 'chevron'}
                  size={18}
                  color={colors.brand}
                />
              </View>
            </SurfaceCard>
          </Pressable>
        ))
      )}
      {status ? (
        <Note
          title="Restore status"
          tone={status.startsWith('Staged') ? 'success' : 'warning'}
        >
          {status}
        </Note>
      ) : null}
      <Button
        label="Restore into a new empty vault"
        variant="secondary"
        disabled={!selected || !status.startsWith('Staged')}
        onPress={() => undefined}
      />
      <Text style={styles.footer}>
        Remote history remains unchanged. Cancelling this screen does not delete
        anything.
      </Text>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  copy: { flex: 1, minWidth: 0 },
  title: { ...type.bodyBold, color: colors.textDark },
  detail: { ...type.data, color: colors.muted, marginTop: 4 },
  footer: {
    ...type.data,
    color: colors.muted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
