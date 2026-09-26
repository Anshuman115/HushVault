import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Note } from '../components/Note';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import { ProviderMark } from '../components/ProviderMark';
import { colors, radius, spacing, type } from '../theme';
import { VaultSession } from '../domain/vaultSession';
import { VaultItem } from '../repositories/manifestRepository';
import { selectVideoRevisions } from '../backup/videoSelection';
import { syncItem } from '../storage/sync';
import { configuredProviderForSync } from '../storage/providerRuntime';
import { PROVIDER_CATALOG } from '../providers/catalog';
import type { StorageProvider } from '../storage/StorageProvider';

type BackupNavigation = { goBack: () => void };

export type BackupScreenProps = {
  session: VaultSession;
  onLock: () => void;
  navigation?: BackupNavigation;
  onBack?: () => void;
  onConfigureProvider?: () => void;
};

type ProviderState = {
  label: string;
  provider: StorageProvider;
};

type BackupKind = 'photos' | 'videos' | null;

function revisionId(item: VaultItem): string {
  return (item as VaultItem & { revisionId?: string }).revisionId ?? item.id;
}

function isVideo(item: VaultItem): boolean {
  return item.mimeType.startsWith('video/');
}

function isPhoto(item: VaultItem): boolean {
  return item.mimeType.startsWith('image/');
}

export function BackupScreen({
  session,
  onLock,
  navigation,
  onBack,
  onConfigureProvider,
}: BackupScreenProps) {
  const { width } = useWindowDimensions();
  const wide = width >= 560;
  const [items, setItems] = useState<VaultItem[]>([]);
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);
  const [provider, setProvider] = useState<ProviderState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<BackupKind>(null);
  const [status, setStatus] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextItems, resolved] = await Promise.all([
        session.repository.listItems(),
        configuredProviderForSync(),
      ]);
      setItems(nextItems);
      setProvider(resolved);
      setSelectedVideoIds(current =>
        current.filter(id =>
          nextItems.some(item => item.id === id && isVideo(item)),
        ),
      );
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not load backup status.',
      );
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  const photos = useMemo(() => items.filter(isPhoto), [items]);
  const videos = useMemo(() => items.filter(isVideo), [items]);
  const selectedVideos = useMemo(
    () =>
      selectVideoRevisions(
        videos.map(item => ({
          id: item.id,
          revisionId: revisionId(item),
          kind: 'video' as const,
        })),
        selectedVideoIds,
      ),
    [selectedVideoIds, videos],
  );

  function goBack() {
    if (onBack) onBack();
    else navigation?.goBack();
  }

  function requireProvider(): ProviderState | null {
    if (provider) return provider;
    setStatus('Connect a backup provider before sending encrypted media.');
    return null;
  }

  async function backupItems(
    kind: Exclude<BackupKind, null>,
    selected: VaultItem[],
  ) {
    const destination = requireProvider();
    if (!destination || selected.length === 0) return;
    setBusy(kind);
    setStatus('');
    let succeeded = 0;
    let failed = 0;
    try {
      for (const item of selected) {
        try {
          await syncItem(session.repository, destination.provider, item);
          succeeded += 1;
        } catch {
          failed += 1;
        }
      }
      setStatus(
        failed === 0
          ? `${succeeded} ${kind === 'photos' ? 'photo' : 'video'}${
              succeeded === 1 ? '' : 's'
            } backed up to ${destination.label}.`
          : `${succeeded} backed up, ${failed} failed. Try again when you are on Wi-Fi.`,
      );
    } finally {
      setBusy(null);
    }
  }

  function toggleVideo(id: string) {
    setSelectedVideoIds(current =>
      current.includes(id)
        ? current.filter(value => value !== id)
        : [...current, id],
    );
  }

  function configureProvider() {
    onConfigureProvider?.();
  }

  return (
    <Screen
      scroll
      title="Backup"
      subtitle="Photos can be sent together. Videos always stay opt-in."
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={goBack}
          style={styles.back}
        >
          <Icon name="back" size={18} color={colors.textDark} />
        </Pressable>
      }
    >
      <ArchiveLabel>Destination</ArchiveLabel>
      {loading ? (
        <Note
          title="Checking destination"
          icon={<Icon name="cloud" size={20} color={colors.brand} />}
        >
          Looking for a connected backup provider.
        </Note>
      ) : provider ? (
        <SurfaceCard>
          <View style={styles.providerRow}>
            <ProviderMark name={provider.label} />
            <View style={styles.copy}>
              <Text style={styles.cardTitle}>{provider.label}</Text>
              <Text style={styles.detail}>
                Encrypted objects only. Wi-Fi is preferred.
              </Text>
            </View>
            <Icon name="check" size={20} color={colors.success} />
          </View>
        </SurfaceCard>
      ) : (
        <SurfaceCard>
          <View style={styles.providerRow}>
            <View style={styles.iconPlate}>
              <Icon name="cloudOff" size={22} color={colors.brand} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.cardTitle}>No provider connected</Text>
              <Text style={styles.detail}>
                Your vault stays local until you choose a destination.
              </Text>
            </View>
          </View>
          <View style={styles.actionTop}>
            <Button
              label="Choose backup provider"
              variant="secondary"
              onPress={configureProvider}
            />
          </View>
        </SurfaceCard>
      )}

      {status ? (
        <Note
          title="Backup status"
          tone={status.includes('failed') ? 'warning' : 'success'}
        >
          {status}
        </Note>
      ) : null}

      <View style={[styles.actionGrid, wide && styles.actionGridWide]}>
        <SurfaceCard>
          <View style={styles.cardHeading}>
            <View style={styles.iconPlate}>
              <Icon name="photo" size={22} color={colors.brand} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.cardTitle}>Photos</Text>
              <Text style={styles.detail}>
                {photos.length} available for backup
              </Text>
            </View>
          </View>
          <Text style={styles.body}>
            Back up all photos currently in your vault. New photos may be queued
            automatically later.
          </Text>
          <View style={styles.actionTop}>
            <Button
              label="Back up photos"
              onPress={() => {
                backupItems('photos', photos).catch(() => undefined);
              }}
              disabled={photos.length === 0 || !provider}
              loading={busy === 'photos'}
              icon={<Icon name="cloud" size={18} color={colors.white} />}
            />
          </View>
        </SurfaceCard>

        <SurfaceCard>
          <View style={styles.cardHeading}>
            <View style={styles.iconPlate}>
              <Icon name="video" size={22} color={colors.brand} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.cardTitle}>Videos</Text>
              <Text style={styles.detail} accessibilityLiveRegion="polite">
                {selectedVideos.length} selected of {videos.length}
              </Text>
            </View>
          </View>
          <Text style={styles.body}>
            Select the exact videos you want to send. Videos are never backed up
            automatically.
          </Text>
          <View style={styles.actionTop}>
            <Button
              label={`Back up selected videos (${selectedVideos.length})`}
              onPress={() => {
                backupItems(
                  'videos',
                  videos.filter(item =>
                    selectedVideos.some(selected => selected.id === item.id),
                  ),
                ).catch(() => undefined);
              }}
              disabled={selectedVideos.length === 0 || !provider}
              loading={busy === 'videos'}
              icon={<Icon name="video" size={18} color={colors.white} />}
            />
          </View>
        </SurfaceCard>
      </View>

      <ArchiveLabel>Choose videos</ArchiveLabel>
      {videos.length === 0 ? (
        <SurfaceCard>
          <Text style={styles.detail}>No videos are in your vault yet.</Text>
        </SurfaceCard>
      ) : (
        <SurfaceCard padded={false}>
          {videos.map((item, index) => {
            const selected = selectedVideoIds.includes(item.id);
            return (
              <View
                key={item.id}
                style={[
                  styles.videoRow,
                  index === videos.length - 1 && styles.lastRow,
                ]}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Select ${item.name} for video backup`}
                  accessibilityState={{ checked: selected }}
                  onPress={() => toggleVideo(item.id)}
                  style={[styles.checkbox, selected && styles.checkboxSelected]}
                >
                  {selected ? (
                    <Icon name="check" size={16} color={colors.white} />
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    selected ? `Deselect ${item.name}` : `Select ${item.name}`
                  }
                  accessibilityState={{ selected }}
                  onPress={() => toggleVideo(item.id)}
                  style={styles.videoCopy}
                >
                  <Text numberOfLines={1} style={styles.videoName}>
                    {item.name}
                  </Text>
                  <Text style={styles.detail}>
                    Exact revision {revisionId(item)}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Back up ${item.name}`}
                  onPress={() => {
                    backupItems('videos', [item]).catch(() => undefined);
                  }}
                  disabled={!provider || busy !== null}
                  style={styles.singleAction}
                >
                  <Text style={styles.singleActionText}>Back up</Text>
                </Pressable>
              </View>
            );
          })}
        </SurfaceCard>
      )}

      <ArchiveLabel>More destinations</ArchiveLabel>
      <View accessibilityLabel="Coming soon backup providers">
        {PROVIDER_CATALOG.filter(entry => !entry.available).map(entry => (
          <View key={entry.id} style={styles.comingSoonRow}>
            <ProviderMark name={entry.label} />
            <View style={styles.copy}>
              <Text style={styles.cardTitle}>{entry.label}</Text>
              <Text style={styles.detail}>
                {entry.unavailableReason ??
                  'Provider integration is not available yet.'}
              </Text>
            </View>
            <Text
              accessibilityLabel={`${entry.label} Coming soon`}
              style={styles.comingSoon}
            >
              Coming soon
            </Text>
          </View>
        ))}
      </View>

      <Note
        title="Your choice matters"
        icon={<Icon name="shield" size={20} color={colors.brand} />}
      >
        Switching providers does not delete older remote copies. Video backup
        always requires an explicit tap.
      </Note>

      <View style={styles.lockAction}>
        <Button
          label="Lock Vault"
          variant="ghost"
          onPress={onLock}
          icon={<Icon name="lock" size={18} color={colors.muted} />}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  iconPlate: {
    width: 42,
    height: 42,
    borderRadius: radius.sm,
    backgroundColor: colors.sageSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0 },
  cardTitle: { ...type.bodyBold, color: colors.textDark },
  detail: { ...type.data, color: colors.muted, marginTop: 3 },
  body: { ...type.data, color: colors.muted, lineHeight: 20 },
  actionTop: { marginTop: spacing.md },
  actionGrid: { gap: spacing.md },
  actionGridWide: { flexDirection: 'row', alignItems: 'stretch' },
  videoRow: {
    minHeight: 76,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  lastRow: { borderBottomWidth: 0 },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxSelected: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  videoCopy: { flex: 1, minWidth: 0, paddingVertical: 6 },
  videoName: { ...type.bodyBold, color: colors.textDark },
  singleAction: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleActionText: { ...type.dataBold, color: colors.brandDark },
  comingSoonRow: {
    minHeight: 68,
    padding: spacing.sm,
    backgroundColor: colors.paper,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  comingSoon: {
    ...type.label,
    color: colors.muted,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  lockAction: { marginTop: spacing.lg },
});
