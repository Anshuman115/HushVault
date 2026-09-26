import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../components/EmptyState';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { PillTabs } from '../components/PillTabs';
import { VaultCard } from '../components/VaultCard';
import { colors, type } from '../theme';
import { VaultSession } from '../domain/vaultSession';
import { validateImport } from '../domain/importValidation';
import { pickFileBytes, pickMedia } from '../platform/mediaPicker';
import { getMediaDurationMs } from '../platform/mediaDuration';
import { bytesToDataUri } from '../platform/privateFileSystem';
import { VaultItem } from '../repositories/manifestRepository';
import { queueConfiguredAutomaticPhotoBackup } from '../backup/automaticBackup';
import {
  GallerySort,
  reorderVisible,
  sortGalleryItems,
} from '../domain/galleryOrder';

type Props = {
  session: VaultSession;
  onLock: () => void;
  onSettings: () => void;
  onOpen: (id: string) => void;
};
type Filter = 'all' | 'photo' | 'video';

export function VaultScreen({ session, onLock, onSettings, onOpen }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isLandscape = width > height;
  const columns = width >= 1100 ? 5 : width >= 800 ? 4 : width >= 520 ? 3 : 2;
  const [items, setItems] = useState<VaultItem[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sortMode, setSortMode] = useState<GallerySort>('date-desc');
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const queueAutomaticBackup = useCallback(async () => {
    try {
      const result = await queueConfiguredAutomaticPhotoBackup({
        repository: session.repository,
      });
      if (result.status === 'queued')
        setBackupNotice(
          'Photos prepared for encrypted background backup. Android will transfer them when the destination is available.',
        );
      else if (result.status === 'unavailable')
        setBackupNotice(
          result.message ??
            'Automatic photo backup is unavailable on this device.',
        );
      else setBackupNotice(null);
    } catch {
      setBackupNotice('Automatic photo backup is unavailable right now.');
    }
  }, [session]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [next, nextCustomOrder] = await Promise.all([
        session.repository.listItems(),
        session.repository.getCustomOrder(),
      ]);
      setItems(next);
      setCustomOrder(nextCustomOrder);
      const imageItems = next
        .filter(item => item.mimeType.startsWith('image/'))
        .slice(0, 12);
      const loaded = await Promise.all(
        imageItems.map(async item => {
          try {
            return [
              item.id,
              bytesToDataUri(
                await session.repository.readBytes(item.id),
                item.mimeType,
              ),
            ] as const;
          } catch {
            return null;
          }
        }),
      );
      setPreviews(
        Object.fromEntries(
          loaded.filter((entry): entry is readonly [string, string] =>
            Boolean(entry),
          ),
        ),
      );
    } finally {
      setRefreshing(false);
    }
  }, [session]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    queueAutomaticBackup().catch(() => undefined);
  }, [queueAutomaticBackup]);

  async function importMedia() {
    setBusy(true);
    try {
      const picked = await pickMedia();
      let imported = 0;
      let duplicates = 0;
      let importedPhotos = false;
      for (const file of picked) {
        const validation = validateImport(file);
        if (!validation.ok) {
          Alert.alert('Unsupported file', validation.reason);
          continue;
        }
        const durationMs =
          validation.kind === 'video'
            ? await getMediaDurationMs(file.uri)
            : null;
        const result = await session.repository.importBytes({
          name: file.name || 'Untitled media',
          mimeType: file.type || `${validation.kind}/*`,
          bytes: await pickFileBytes(file),
          ...(durationMs === null ? {} : { durationMs }),
        });
        if (result.duplicate) duplicates += 1;
        else {
          imported += 1;
          importedPhotos ||= validation.kind === 'image';
        }
      }
      await refresh();
      if (importedPhotos) await queueAutomaticBackup();
      if (duplicates)
        Alert.alert(
          'Already in your vault',
          `${duplicates} item${duplicates === 1 ? '' : 's'} already existed.`,
        );
      else if (imported)
        Alert.alert(
          'Imported',
          `${imported} item${
            imported === 1 ? '' : 's'
          } encrypted and stored locally.`,
        );
    } catch (error) {
      if (!(error as { code?: string })?.code?.includes('OPERATION_CANCELED'))
        Alert.alert(
          'Import stopped',
          error instanceof Error
            ? error.message
            : 'The file could not be imported.',
        );
    } finally {
      setBusy(false);
    }
  }

  function chooseSort() {
    const options: Array<{ text: string; value: GallerySort }> = [
      { text: 'Newest first', value: 'date-desc' },
      { text: 'Oldest first', value: 'date-asc' },
      { text: 'Name A to Z', value: 'name-asc' },
      { text: 'Name Z to A', value: 'name-desc' },
      { text: 'Largest first', value: 'size-desc' },
      { text: 'Smallest first', value: 'size-asc' },
      { text: 'Longest video first', value: 'duration-desc' },
      { text: 'Shortest video first', value: 'duration-asc' },
      { text: 'Custom order', value: 'custom' },
    ];
    Alert.alert(
      'Arrange your gallery',
      'Choose how HushVault displays your private media.',
      options.map(option => ({
        text: option.text,
        onPress: async () => {
          setSortMode(option.value);
          if (option.value === 'custom') {
            await session.repository.setCustomOrder(customOrder);
          }
        },
      })),
    );
  }

  async function moveCustomItem(itemId: string, direction: -1 | 1) {
    const visibleIds = new Set(filtered.map(item => item.id));
    const visibleOrder = customOrder.filter(id => visibleIds.has(id));
    const index = visibleOrder.indexOf(itemId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= visibleOrder.length) return;
    const nextVisibleOrder = visibleOrder.slice();
    [nextVisibleOrder[index], nextVisibleOrder[nextIndex]] = [
      nextVisibleOrder[nextIndex],
      nextVisibleOrder[index],
    ];
    const nextOrder = reorderVisible(customOrder, nextVisibleOrder);
    try {
      await session.repository.setCustomOrder(nextOrder);
      setCustomOrder(nextOrder);
    } catch (error) {
      Alert.alert(
        'Could not arrange gallery',
        error instanceof Error ? error.message : 'Try again.',
      );
    }
  }

  const filtered = sortGalleryItems(items, sortMode, customOrder).filter(
    item =>
      filter === 'all' ||
      (filter === 'photo'
        ? item.mimeType.startsWith('image/')
        : item.mimeType.startsWith('video/')),
  );
  return (
    <View style={styles.root}>
      <FlatList
        key={columns}
        style={styles.list}
        data={filtered}
        keyExtractor={item => item.id}
        numColumns={columns}
        contentContainerStyle={[
          styles.content,
          { paddingTop: 16 + insets.top, paddingBottom: 160 + insets.bottom },
        ]}
        columnWrapperStyle={filtered.length ? styles.column : undefined}
        ListHeaderComponent={
          <View>
            <View style={styles.header}>
              <View style={styles.lockup}>
                <BrandMark size="compact" />
                <Text style={styles.wordmark}>
                  Hush<Text style={styles.brand}>Vault</Text>
                </Text>
              </View>
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Settings"
                  onPress={onSettings}
                  style={styles.iconButton}
                >
                  <Icon name="settings" size={18} color={colors.textDark} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Lock vault"
                  onPress={onLock}
                  style={styles.iconButton}
                >
                  <Icon name="lock" size={18} color={colors.textDark} />
                </Pressable>
              </View>
            </View>
            <Text style={styles.title}>Your Vault</Text>
            <Text style={styles.subtitle}>
              {items.length
                ? `${items.length} private item${
                    items.length === 1 ? '' : 's'
                  } stored securely on this device.`
                : 'Your private media, kept safe.'}
            </Text>
            {backupNotice ? (
              <Text
                accessibilityLabel="Automatic backup status"
                style={styles.backupNotice}
              >
                {backupNotice}
              </Text>
            ) : null}
            <View style={styles.tabs}>
              <View style={styles.tabsFill}>
                <PillTabs
                  tabs={[
                    { key: 'photo', label: 'Photos' },
                    { key: 'video', label: 'Videos' },
                    { key: 'all', label: 'All' },
                  ]}
                  selected={filter}
                  onChange={value => setFilter(value as Filter)}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Arrange gallery"
                onPress={chooseSort}
                style={styles.sortButton}
              >
                <Icon name="sort" size={16} color={colors.brand} />
                <Text style={styles.sortText}>Arrange</Text>
              </Pressable>
            </View>
            {sortMode === 'custom' && filtered.length ? (
              <View style={styles.orderPanel}>
                <Text style={styles.orderTitle}>Custom order</Text>
                <Text style={styles.orderHint}>
                  Move items without changing the order of hidden media.
                </Text>
                {filtered.map((item, index) => (
                  <View key={item.id} style={styles.orderRow}>
                    <Text numberOfLines={1} style={styles.orderName}>
                      {index + 1}. {item.name}
                    </Text>
                    <View style={styles.orderActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${item.name} earlier`}
                        accessibilityState={{ disabled: index === 0 }}
                        disabled={index === 0}
                        onPress={() => moveCustomItem(item.id, -1)}
                        style={styles.moveButton}
                      >
                        <Text style={styles.moveText}>Up</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${item.name} later`}
                        accessibilityState={{
                          disabled: index === filtered.length - 1,
                        }}
                        disabled={index === filtered.length - 1}
                        onPress={() => moveCustomItem(item.id, 1)}
                        style={styles.moveButton}
                      >
                        <Text style={styles.moveText}>Down</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          refreshing ? null : items.length ? (
            <View style={styles.filteredEmpty}>
              <Text style={styles.subtitle}>
                No {filter === 'video' ? 'videos' : 'photos'} yet.
              </Text>
            </View>
          ) : (
            <EmptyState onImport={importMedia} />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.brand}
          />
        }
        renderItem={({ item, index }) => (
          <VaultCard
            item={item}
            index={index}
            columns={columns}
            previewUri={previews[item.id]}
            onPress={() => onOpen(item.id)}
          />
        )}
      />
      {items.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Import Media"
          accessibilityHint="Choose a photo or video to encrypt into this vault"
          disabled={busy}
          onPress={importMedia}
          style={[
            styles.fab,
            isLandscape && styles.fabLandscape,
            isLandscape
              ? {
                  top: 16 + insets.top,
                  right: Math.max(24, (width - 1100) / 2 + 24),
                }
              : {
                  bottom: 80 + insets.bottom,
                  right: Math.max(24, (width - 1100) / 2 + 24),
                },
            busy && styles.disabled,
          ]}
        >
          <Icon name="plus" size={19} color={colors.white} />
          {!isLandscape ? (
            <Text style={styles.fabText}>
              {busy ? 'Importing...' : 'Import Media'}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      <View
        style={[
          styles.bottomNav,
          { paddingBottom: insets.bottom, minHeight: 64 + insets.bottom },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="All media"
          accessibilityState={{ selected: filter === 'all' }}
          onPress={() => setFilter('all')}
          style={styles.navItem}
        >
          <Icon
            name="cabinet"
            size={18}
            color={filter === 'all' ? colors.brand : colors.muted}
          />
          <Text style={[styles.navText, filter === 'all' && styles.navActive]}>
            Vault
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show photos"
          accessibilityState={{ selected: filter === 'photo' }}
          onPress={() => setFilter('photo')}
          style={styles.navItem}
        >
          <Icon
            name="photo"
            size={18}
            color={filter === 'photo' ? colors.brand : colors.muted}
          />
          <Text
            style={[styles.navText, filter === 'photo' && styles.navActive]}
          >
            Photos
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={onSettings}
          style={styles.navItem}
        >
          <Icon name="settings" size={18} color={colors.muted} />
          <Text style={styles.navText}>Settings</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ivory },
  list: { flex: 1, width: '100%', maxWidth: 1100, alignSelf: 'center' },
  filteredEmpty: { paddingVertical: 64, alignItems: 'center' },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 116,
  },
  column: { gap: 0 },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: {
    ...type.title,
    fontFamily: type.bodyBold.fontFamily,
    color: colors.textDark,
    fontSize: 18,
  },
  brand: { color: colors.brand },
  actions: { flexDirection: 'row', gap: 8 },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { ...type.display, color: colors.textDark, fontSize: 30 },
  subtitle: { ...type.body, color: colors.muted, marginTop: 5 },
  backupNotice: {
    ...type.data,
    color: colors.muted,
    marginTop: 8,
    lineHeight: 18,
  },
  tabs: {
    marginTop: 22,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tabsFill: { flex: 1, minWidth: 0 },
  sortButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sortText: { ...type.dataBold, color: colors.brand },
  orderPanel: {
    marginBottom: 16,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderTitle: { ...type.bodyBold, color: colors.textDark },
  orderHint: {
    ...type.data,
    color: colors.muted,
    marginTop: 3,
    marginBottom: 8,
  },
  orderRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  orderName: { ...type.dataBold, color: colors.textDark, flex: 1 },
  orderActions: { flexDirection: 'row', gap: 6 },
  moveButton: {
    minWidth: 48,
    minHeight: 40,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.ivory,
  },
  moveText: { ...type.dataBold, color: colors.brand },
  fab: {
    position: 'absolute',
    paddingHorizontal: 20,
    bottom: 66,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  fabLandscape: {
    width: 48,
    height: 48,
    paddingHorizontal: 0,
    borderRadius: 24,
  },
  fabText: { ...type.bodyBold, color: colors.white },
  disabled: { opacity: 0.6 },
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    minHeight: 64,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  navItem: {
    minWidth: 64,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  navText: { ...type.data, color: colors.muted, fontSize: 11 },
  navActive: { color: colors.brand, fontFamily: type.bodyBold.fontFamily },
});
