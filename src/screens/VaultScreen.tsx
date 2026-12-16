import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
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
import { LegacyEmptyState as EmptyState } from '../components/LegacyEmptyState';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { LegacyButton as Button } from '../components/LegacyButton';
import { PillTabs } from '../components/PillTabs';
import { VaultCard } from '../components/VaultCard';
import { colors, type } from '../theme';
import {
  importMedia as importLibraryMedia,
  LibraryItem,
  listLibrary,
  setLibraryOrder,
} from '../platform/localLibrary';
import { pickMedia } from '../platform/mediaPicker';
import {
  acknowledgeUpload,
  cancelDownload,
  cancelUpload,
  downloadItem,
  DownloadStatus,
  downloadStatus,
  startUpload,
  UploadStatus,
  uploadStatus,
} from '../platform/cloudVault';
import { uploadSummary } from '../domain/uploadSummary';
import { GallerySort, reorderVisible, sortItems } from '../domain/galleryOrder';
import { loadPreferences, savePreferences } from '../platform/preferences';

type Props = {
  onLock: () => void;
  onSettings: () => void;
  onOpen: (id: string) => void;
};
type Filter = 'all' | 'photo' | 'video';

const sortOptions: Array<{ text: string; value: GallerySort }> = [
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

export function VaultScreen({ onLock, onSettings, onOpen }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isLandscape = width > height;
  const columns = width >= 1100 ? 5 : width >= 800 ? 4 : width >= 520 ? 3 : 2;
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sortMode, setSortMode] = useState<GallerySort>('date-desc');
  const [sortOpen, setSortOpen] = useState(false);
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const uploading = upload?.running ?? false;
  const [downloading, setDownloading] = useState<LibraryItem | null>(null);
  const [download, setDownload] = useState<DownloadStatus | null>(null);
  const activeDownload = useRef<{ cancelled: boolean } | null>(null);

  useEffect(() => {
    loadPreferences().then(preferences => setSortMode(preferences.gallerySort));
  }, []);

  const stopDownload = useCallback(() => {
    const run = activeDownload.current;
    if (!run) return;
    run.cancelled = true;
    cancelDownload();
  }, []);

  // Locking unmounts this screen; the native download must not finish into a vault that is closed.
  useEffect(() => stopDownload, [stopDownload]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const library = await listLibrary();
      setItems(library.items);
      setCustomOrder(library.order);
    } finally {
      setRefreshing(false);
    }
  }, []);

  // The summary of a run that ended is kept natively until it is shown once here.
  const showFinishedUpload = useCallback(
    async (finished: UploadStatus) => {
      await refresh();
      setNotice(uploadSummary(finished));
      await acknowledgeUpload();
    },
    [refresh],
  );

  useFocusEffect(
    useCallback(() => {
      setNotice('');
      refresh();
      uploadStatus().then(next => {
        setUpload(next);
        if (!next.running && uploadSummary(next)) showFinishedUpload(next);
      });
    }, [refresh, showFinishedUpload]),
  );

  // The upload runs in a native job that outlives this screen, so progress is read from it.
  useEffect(() => {
    if (!uploading) return undefined;
    let active = true;
    const timer = setInterval(async () => {
      const next = await uploadStatus();
      if (!active) return;
      setUpload(next);
      if (!next.running) await showFinishedUpload(next);
    }, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [uploading, showFinishedUpload]);

  // Like the upload, the download runs in the native module, so progress is read from it.
  useEffect(() => {
    if (!downloading) return undefined;
    let active = true;
    const timer = setInterval(async () => {
      const next = await downloadStatus();
      if (active) setDownload(next);
    }, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [downloading]);

  async function openItem(item: LibraryItem) {
    if (item.state !== 'cloudOnly') {
      onOpen(item.id);
      return;
    }
    if (downloading) return;
    if (!item.spaceConnected) {
      setNotice(`Connect ${item.spaceLabel} to download`);
      return;
    }
    setNotice('');
    setDownload(null);
    setDownloading(item);
    const run = { cancelled: false };
    activeDownload.current = run;
    try {
      await downloadItem(item.id);
      if (!run.cancelled) onOpen(item.id);
    } catch (error) {
      if (!run.cancelled)
        setNotice(
          `${
            error instanceof Error
              ? error.message
              : 'The download did not finish'
          }. Tap the item to try again.`,
        );
    } finally {
      activeDownload.current = null;
      setDownloading(null);
      refresh();
    }
  }

  async function startUploadRun() {
    setNotice('');
    try {
      await startUpload(
        items.filter(item => item.state === 'onPhone').map(item => item.id),
      );
      setUpload(await uploadStatus());
    } catch (error) {
      Alert.alert(
        'Upload not started',
        error instanceof Error ? error.message : 'Try again.',
      );
    }
  }

  async function importMedia() {
    setBusy(true);
    setNotice('');
    try {
      const uris = await pickMedia();
      if (!uris.length) return;
      const { added, skipped, failed } = await importLibraryMedia(uris);
      await refresh();
      setNotice(
        [
          `${added.length} added`,
          skipped && `${skipped} skipped`,
          failed && `${failed} could not be read`,
        ]
          .filter(Boolean)
          .join(', '),
      );
    } catch (error) {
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
      await setLibraryOrder(nextOrder);
      setCustomOrder(nextOrder);
    } catch (error) {
      Alert.alert(
        'Could not arrange gallery',
        error instanceof Error ? error.message : 'Try again.',
      );
    }
  }

  const filtered = sortItems(items, sortMode, customOrder).filter(
    item => filter === 'all' || item.kind === filter,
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
                ? `${items.length} private item${items.length === 1 ? '' : 's'}`
                : 'Your private media, kept safe.'}
            </Text>
            {notice ? (
              <Text accessibilityLiveRegion="polite" style={styles.notice}>
                {notice}
              </Text>
            ) : null}
            {uploading ? (
              <View style={styles.uploadRow}>
                <Text
                  accessibilityLiveRegion="polite"
                  style={styles.uploadText}
                >
                  {`Uploading ${Math.min(
                    upload!.doneItems + 1,
                    upload!.totalItems,
                  )} of ${upload!.totalItems}`}
                </Text>
                <Button
                  label="Cancel upload"
                  variant="secondary"
                  onPress={() => cancelUpload()}
                />
              </View>
            ) : downloading ? (
              <View style={styles.uploadRow}>
                <Text
                  accessibilityLiveRegion="polite"
                  style={styles.uploadText}
                >
                  {download && download.totalBytes > 0
                    ? `Downloading ${downloading.name}, ${Math.floor(
                        (download.receivedBytes * 100) / download.totalBytes,
                      )}%`
                    : `Downloading ${downloading.name}`}
                </Text>
                <Button
                  label="Cancel download"
                  variant="secondary"
                  onPress={stopDownload}
                />
              </View>
            ) : items.some(item => item.state === 'onPhone') ? (
              <View style={styles.uploadRow}>
                <Button label="Upload" onPress={startUploadRun} />
              </View>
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
                accessibilityState={{ expanded: sortOpen }}
                onPress={() => setSortOpen(open => !open)}
                style={styles.sortButton}
              >
                <Icon name="sort" size={16} color={colors.brand} />
                <Text style={styles.sortText}>Arrange</Text>
              </Pressable>
            </View>
            {sortOpen ? (
              <View style={styles.orderPanel}>
                <Text style={styles.orderTitle}>Arrange your gallery</Text>
                {sortOptions.map(option => (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityLabel={option.text}
                    accessibilityState={{ selected: option.value === sortMode }}
                    onPress={() => {
                      setSortMode(option.value);
                      setSortOpen(false);
                      savePreferences({ gallerySort: option.value }).catch(
                        () => undefined,
                      );
                    }}
                    style={styles.orderRow}
                  >
                    <Text style={styles.orderName}>{option.text}</Text>
                    {option.value === sortMode ? (
                      <Icon name="check" size={18} color={colors.brand} />
                    ) : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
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
            <EmptyState onImport={importMedia} busy={busy} />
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
            onPress={() => openItem(item)}
          />
        )}
      />
      {items.length && !sortOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Import Media"
          accessibilityHint="Choose photos or videos to add to this vault"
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
  notice: { ...type.dataBold, color: colors.brand, marginTop: 10 },
  uploadRow: { marginTop: 14, gap: 8 },
  uploadText: { ...type.dataBold, color: colors.textDark },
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
