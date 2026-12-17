import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  BackHandler,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar } from '../components/ActionBar';
import { AppBar } from '../components/AppBar';
import { CustomOrderPanel } from '../components/CustomOrderPanel';
import { Dialog } from '../components/Dialog';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { GalleryTile } from '../components/GalleryTile';
import { IconButton } from '../components/IconButton';
import { LoadingState } from '../components/LoadingState';
import { OptionSheet } from '../components/OptionSheet';
import { ProgressStrip } from '../components/ProgressStrip';
import { SegmentedControl } from '../components/SegmentedControl';
import { SelectionBar } from '../components/SelectionBar';
import { ItemStatus } from '../components/StatusMark';
import { useToast } from '../components/Toast';
import { useRunItemAction } from '../components/useRunItemAction';
import { useUploadTarget } from '../components/useUploadTarget';
import { useStyles, useTheme } from '../components/useTheme';
import { GallerySort, reorderVisible, sortItems } from '../domain/galleryOrder';
import {
  confirmation,
  eligibility,
  ItemAction,
  skippedText,
} from '../domain/itemActions';
import { uploadSummary } from '../domain/uploadSummary';
import {
  acknowledgeUpload,
  cancelUpload,
  UploadStatus,
  uploadStatus,
} from '../platform/cloudVault';
import {
  importMedia as importLibraryMedia,
  LibraryItem,
  listLibrary,
  setLibraryOrder,
} from '../platform/localLibrary';
import { pickMedia } from '../platform/mediaPicker';
import { loadPreferences, savePreferences } from '../platform/preferences';
import { Colors, size, space } from '../theme';

type Props = {
  onSettings: () => void;
  onOpen: (id: string, ids: string[]) => void;
};
type Filter = 'all' | 'photo' | 'video';
type Message = { title: string; message: string };
type Pending = Message & {
  action: Exclude<ItemAction, 'upload'>;
  ids: string[];
  confirmLabel: string;
};

const TILE_GAP = 2;
const WIDE_SCREEN_DP = 600;

const filterOptions: Array<{ label: string; value: Filter }> = [
  { label: 'All', value: 'all' },
  { label: 'Photos', value: 'photo' },
  { label: 'Videos', value: 'video' },
];

const sortOptions: Array<{ label: string; value: GallerySort }> = [
  { label: 'Newest first', value: 'date-desc' },
  { label: 'Oldest first', value: 'date-asc' },
  { label: 'Name A to Z', value: 'name-asc' },
  { label: 'Name Z to A', value: 'name-desc' },
  { label: 'Largest first', value: 'size-desc' },
  { label: 'Smallest first', value: 'size-asc' },
  { label: 'Longest first', value: 'duration-desc' },
  { label: 'Shortest first', value: 'duration-asc' },
  { label: 'Custom', value: 'custom' },
];

const noRunIds: ReadonlySet<string> = new Set();

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function VaultScreen({ onSettings, onOpen }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const runItemAction = useRunItemAction();
  const { chooseTarget, sheet: uploadTargetSheet } = useUploadTarget();
  const columns = width >= WIDE_SCREEN_DP ? 5 : 3;
  const edge = Math.floor((width - TILE_GAP * (columns - 1)) / columns);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sortMode, setSortMode] = useState<GallerySort>('date-desc');
  const [sortOpen, setSortOpen] = useState(false);
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const uploading = upload?.running ?? false;
  const selecting = selected.size > 0;

  useEffect(() => {
    loadPreferences().then(preferences => setSortMode(preferences.gallerySort));
  }, []);

  // Back leaves selection before it leaves the screen.
  useEffect(() => {
    if (!selecting) return undefined;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        setSelected(new Set());
        return true;
      },
    );
    return () => subscription.remove();
  }, [selecting]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const library = await listLibrary();
      setItems(library.items);
      setCustomOrder(library.order);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorText(error, 'The gallery could not be read.'));
    } finally {
      setRefreshing(false);
      setLoaded(true);
    }
  }, []);

  // The summary of a run that ended is kept natively until it is shown once here.
  const showFinishedUpload = useCallback(
    async (finished: UploadStatus) => {
      await refresh();
      const summary = uploadSummary(finished);
      if (finished.error || finished.noRoom.length)
        setMessage({ title: 'Upload not finished', message: summary });
      else toast(summary);
      await acknowledgeUpload();
    },
    [refresh, toast],
  );

  useFocusEffect(
    useCallback(() => {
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

  const filtered = useMemo(
    () =>
      sortItems(items, sortMode, customOrder).filter(
        item => filter === 'all' || item.kind === filter,
      ),
    [items, sortMode, customOrder, filter],
  );
  const runIds = useMemo(
    () => (uploading ? new Set(upload!.runIds) : noRunIds),
    [uploading, upload],
  );
  const sentIds = useMemo(
    () => (uploading ? new Set(upload!.sentIds) : noRunIds),
    [uploading, upload],
  );
  const currentId = uploading ? upload!.currentId : null;
  const percent =
    uploading && upload!.itemTotalBytes > 0
      ? Math.floor((upload!.itemSentBytes * 100) / upload!.itemTotalBytes)
      : 0;
  const selectedItems = useMemo(
    () => items.filter(item => selected.has(item.id)),
    [items, selected],
  );
  const enabled = useMemo(() => {
    const applies = (action: ItemAction) =>
      eligibility(selectedItems, action, uploading, runIds).ids.length > 0;
    return {
      upload: applies('upload'),
      removeFromPhone: applies('removeFromPhone'),
      removeFromCloud: applies('removeFromCloud'),
      deleteFromBoth: applies('deleteFromBoth'),
    };
  }, [selectedItems, uploading, runIds]);

  async function importMedia() {
    if (busy) return;
    setBusy(true);
    try {
      const uris = await pickMedia();
      if (!uris.length) return;
      const { added, skipped, failed } = await importLibraryMedia(uris);
      await refresh();
      toast(
        [
          `${added.length} added`,
          skipped && `${skipped} skipped`,
          failed && `${failed} could not be read`,
        ]
          .filter(Boolean)
          .join(', '),
      );
    } catch (error) {
      toast(errorText(error, 'The file could not be imported.'));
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
      toast(errorText(error, 'Try again.'));
    }
  }

  async function runAction(
    action: ItemAction,
    ids: string[],
    spaceKey: string | null = null,
  ) {
    setPending(null);
    setBusy(true);
    try {
      const { message: result } = await runItemAction(action, ids, spaceKey);
      if (action === 'upload') setUpload(await uploadStatus());
      toast(result);
      setSelected(new Set());
      await refresh();
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    } finally {
      setBusy(false);
    }
  }

  function requestAction(action: ItemAction) {
    const result = eligibility(selectedItems, action, uploading, runIds);
    if (action === 'upload') {
      chooseTarget(key => runAction(action, result.ids, key));
      return;
    }
    const skipped = skippedText(result);
    if (action === 'deleteFromBoth' || skipped)
      setPending({
        action,
        ids: result.ids,
        ...confirmation(action, result.ids.length, skipped),
      });
    else runAction(action, result.ids);
  }

  // Tiles are memoized on primitive props, so their handlers keep one identity and read the latest state here.
  const press = useRef<(id: string) => void>(() => undefined);
  press.current = id => {
    if (!selecting)
      onOpen(
        id,
        filtered.map(shown => shown.id),
      );
    else
      setSelected(previous => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
      });
  };
  const onTilePress = useCallback((id: string) => press.current(id), []);
  const onTileLongPress = useCallback(
    (id: string) =>
      setSelected(previous =>
        previous.has(id) ? previous : new Set(previous).add(id),
      ),
    [],
  );

  const renderItem = useCallback(
    ({ item }: { item: LibraryItem }) => {
      let status: ItemStatus | null = null;
      if (runIds.has(item.id)) {
        if (!sentIds.has(item.id))
          status = item.id === currentId ? 'uploading' : 'waiting';
      } else if (item.state === 'onPhone') status = 'onPhone';
      else if (item.state === 'cloudOnly') status = 'cloudOnly';
      return (
        <GalleryTile
          id={item.id}
          label={`${item.kind === 'video' ? 'Video' : 'Photo'}: ${item.name}`}
          kind={item.kind}
          thumbUri={item.thumbUri}
          fetchThumb={
            !item.thumbUri && item.state === 'cloudOnly' && item.spaceConnected
          }
          durationMs={
            item.kind === 'video' && item.durationMs !== undefined
              ? item.durationMs
              : null
          }
          status={status}
          percent={status === 'uploading' ? percent : null}
          selecting={selecting}
          selected={selected.has(item.id)}
          edge={edge}
          onPress={onTilePress}
          onLongPress={onTileLongPress}
        />
      );
    },
    [
      runIds,
      sentIds,
      currentId,
      percent,
      selecting,
      selected,
      edge,
      onTilePress,
      onTileLongPress,
    ],
  );

  const canUploadAll =
    !uploading && !selecting && items.some(item => item.state === 'onPhone');
  const emptyFilter = filter === 'video' ? 'videos' : 'photos';

  return (
    <View style={styles.root}>
      {selecting ? (
        <SelectionBar
          count={selected.size}
          onClear={() => setSelected(new Set())}
          onSelectAll={() =>
            setSelected(
              previous =>
                new Set([...previous, ...filtered.map(item => item.id)]),
            )
          }
        />
      ) : (
        <AppBar
          title="HushVault"
          trailing={
            <>
              {canUploadAll ? (
                <IconButton
                  icon="cloudUpload"
                  label="Upload all"
                  disabled={busy}
                  onPress={() =>
                    runAction(
                      'upload',
                      items
                        .filter(item => item.state === 'onPhone')
                        .map(item => item.id),
                    )
                  }
                />
              ) : null}
              <IconButton
                icon="plus"
                label="Add media"
                disabled={busy}
                onPress={importMedia}
              />
              <IconButton
                icon="settings"
                label="Settings"
                onPress={onSettings}
              />
            </>
          }
        />
      )}
      <View style={styles.filters}>
        <View style={styles.segments}>
          <SegmentedControl
            options={filterOptions}
            value={filter}
            onChange={setFilter}
          />
        </View>
        <IconButton
          icon="sort"
          label="Arrange"
          onPress={() => setSortOpen(true)}
        />
      </View>
      {uploading ? (
        <ProgressStrip
          label={`Uploading ${Math.min(
            upload!.doneItems + 1,
            upload!.totalItems,
          )} of ${upload!.totalItems}`}
          value={
            upload!.totalBytes > 0
              ? upload!.sentBytes / upload!.totalBytes
              : undefined
          }
          cancelLabel="Cancel upload"
          onCancel={() => cancelUpload()}
        />
      ) : null}
      {!loaded ? (
        <LoadingState />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={refresh} />
      ) : (
        <FlatList
          key={columns}
          data={filtered}
          keyExtractor={item => item.id}
          numColumns={columns}
          renderItem={renderItem}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: selecting ? space.sm : insets.bottom + space.xl },
          ]}
          initialNumToRender={columns * 8}
          windowSize={7}
          removeClippedSubviews
          ListHeaderComponent={
            sortMode === 'custom' && filtered.length ? (
              <CustomOrderPanel items={filtered} onMove={moveCustomItem} />
            ) : null
          }
          ListEmptyComponent={
            items.length ? (
              <EmptyState
                icon={filter === 'video' ? 'video' : 'photo'}
                title={`No ${emptyFilter}`}
              />
            ) : (
              <EmptyState
                icon="photo"
                title="No photos or videos yet"
                action={{
                  label: 'Add photos and videos',
                  onPress: importMedia,
                }}
              />
            )
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              colors={[colors.accent]}
              progressBackgroundColor={colors.surfaceRaised}
            />
          }
        />
      )}
      {selecting ? (
        <ActionBar enabled={enabled} busy={busy} onAction={requestAction} />
      ) : null}
      <OptionSheet
        visible={sortOpen}
        title="Arrange"
        options={sortOptions}
        value={sortMode}
        onSelect={value => {
          setSortMode(value);
          savePreferences({ gallerySort: value }).catch(() => undefined);
        }}
        onClose={() => setSortOpen(false)}
      />
      {uploadTargetSheet}
      <Dialog
        visible={pending !== null}
        title={pending?.title ?? ''}
        message={pending?.message}
        confirmLabel={pending?.confirmLabel ?? ''}
        cancelLabel="Cancel"
        destructive={pending?.action === 'deleteFromBoth'}
        onConfirm={() => runAction(pending!.action, pending!.ids)}
        onClose={() => setPending(null)}
      />
      <Dialog
        visible={message !== null}
        title={message?.title ?? ''}
        message={message?.message}
        confirmLabel="OK"
        onConfirm={() => setMessage(null)}
        onClose={() => setMessage(null)}
      />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    filters: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingLeft: space.lg,
      paddingRight: space.xs,
      height: size.touchTarget + space.sm,
    },
    segments: { flex: 1 },
    content: { flexGrow: 1 },
    column: { gap: TILE_GAP, marginBottom: TILE_GAP },
  });
