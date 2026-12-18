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
  Vibration,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar, BarAction } from '../components/ActionBar';
import { AppBar } from '../components/AppBar';
import { CustomOrderPanel } from '../components/CustomOrderPanel';
import { Dialog } from '../components/Dialog';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { FolderNameDialog } from '../components/FolderNameDialog';
import { GalleryTile } from '../components/GalleryTile';
import { IconButton } from '../components/IconButton';
import { ListRow } from '../components/ListRow';
import { LoadingState } from '../components/LoadingState';
import { OptionSheet } from '../components/OptionSheet';
import { ProgressStrip } from '../components/ProgressStrip';
import { SegmentedControl } from '../components/SegmentedControl';
import { SelectionBar } from '../components/SelectionBar';
import { Sheet } from '../components/Sheet';
import { ItemStatus } from '../components/StatusMark';
import { useToast } from '../components/Toast';
import { useAddToFolder } from '../components/useAddToFolder';
import { useFolderEdit } from '../components/useFolderEdit';
import { useRunItemAction } from '../components/useRunItemAction';
import { useUploadTarget } from '../components/useUploadTarget';
import { needsCloudThumbnail } from '../components/useThumbnailUri';
import { useStyles, useTheme } from '../components/useTheme';
import { dragSelection } from '../domain/dragSelection';
import { formatBytes } from '../domain/formatBytes';
import {
  columnsAfterPinch,
  DEFAULT_GALLERY_COLUMNS,
  GalleryColumns,
} from '../domain/galleryColumns';
import { GallerySort, reorderVisible, sortItems } from '../domain/galleryOrder';
import {
  DEFAULT_VIEW,
  filterItems,
  GalleryScope,
  GalleryView,
  StateFilter,
  TypeFilter,
  viewKey,
} from '../domain/galleryView';
import {
  confirmation,
  countText,
  eligibility,
  ItemAction,
  skippedText,
} from '../domain/itemActions';
import {
  deleteSummary,
  importSummary,
  originalsText,
} from '../domain/importSummary';
import { uploadSummary } from '../domain/uploadSummary';
import {
  acknowledgeUpload,
  cancelUpload,
  UploadStatus,
  uploadStatus,
} from '../platform/cloudVault';
import {
  deleteFolder,
  deleteOriginals,
  importMedia as importLibraryMedia,
  LibraryFolder,
  LibraryItem,
  listLibrary,
  renameFolder,
  setLibraryOrder,
} from '../platform/localLibrary';
import { pickMedia } from '../platform/mediaPicker';
import {
  loadPreferences,
  saveGalleryView,
  savePreferences,
} from '../platform/preferences';
import { Colors, size, space } from '../theme';

type Props = {
  scope: GalleryScope;
  onBack: () => void;
  onOpen: (id: string, ids: string[]) => void;
};
type Message = { title: string; message: string };
type Pending = Message & {
  action: Exclude<ItemAction, 'upload'>;
  ids: string[];
  confirmLabel: string;
};

const TILE_GAP = 2;
const HAPTIC_MS = 10;
// Just after a tile's own long press (500 ms), which starts the selection the drag then extends.
const DRAG_SELECT_DELAY_MS = 600;

const typeOptions: Array<{ label: string; value: TypeFilter }> = [
  { label: 'All', value: 'all' },
  { label: 'Photos', value: 'photo' },
  { label: 'Videos', value: 'video' },
];

const stateOptions: Array<{ label: string; value: StateFilter }> = [
  { label: 'Any', value: 'any' },
  { label: 'On phone', value: 'onPhone' },
  { label: 'Uploaded', value: 'uploaded' },
  { label: 'Cloud only', value: 'cloudOnly' },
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

function galleryTitle(scope: GalleryScope, folder: LibraryFolder | null) {
  switch (scope.kind) {
    case 'all':
      return 'All items';
    case 'favourites':
      return 'Favourites';
    case 'folder':
      return folder?.name ?? '';
  }
}

/** The gallery of All items, of the favourites or of one folder. */
export function VaultScreen({ scope, onBack, onOpen }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const runItemAction = useRunItemAction();
  const { chooseTarget, sheet: uploadTargetSheet } = useUploadTarget();
  const [columns, setColumns] = useState<GalleryColumns>(
    DEFAULT_GALLERY_COLUMNS,
  );
  const edge = Math.floor((width - TILE_GAP * (columns - 1)) / columns);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [view, setView] = useState<GalleryView>(DEFAULT_VIEW);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [stateOpen, setStateOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [customOrder, setCustomOrder] = useState<string[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  // The picked URIs whose originals the user is asked to delete after an import.
  const [originals, setOriginals] = useState<string[] | null>(null);
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const uploading = upload?.running ?? false;
  const selecting = selected.size > 0;
  const scrollY = useRef(0);
  const headerHeight = useRef(0);
  const drag = useRef<{ base: string[]; anchor: number; last: number } | null>(
    null,
  );

  const scopeKey = viewKey(scope);
  useEffect(() => {
    loadPreferences()
      .then(preferences =>
        setView(preferences.galleryViews[scopeKey] ?? DEFAULT_VIEW),
      )
      .catch(() => undefined);
  }, [scopeKey]);

  function changeView(changes: Partial<GalleryView>) {
    const next = { ...view, ...changes };
    setView(next);
    saveGalleryView(scopeKey, next).catch(() => undefined);
  }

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
      setFolders(library.folders);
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
      loadPreferences()
        .then(preferences => setColumns(preferences.galleryColumns))
        .catch(() => undefined);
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

  const folder =
    scope.kind === 'folder'
      ? folders.find(candidate => candidate.id === scope.id) ?? null
      : null;
  // The items of this gallery, before the type and state filters.
  const scoped = useMemo(() => {
    switch (scope.kind) {
      case 'all':
        return items;
      case 'favourites':
        return items.filter(item => item.favourite);
      case 'folder': {
        const members = new Set(folder?.itemIds);
        return items.filter(item => members.has(item.id));
      }
    }
  }, [items, scope, folder]);
  const filtered = useMemo(
    () => filterItems(sortItems(scoped, view.sort, customOrder), view),
    [scoped, view, customOrder],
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
    () => scoped.filter(item => selected.has(item.id)),
    [scoped, selected],
  );
  const selectedSize = useMemo(
    () => selectedItems.reduce((total, item) => total + item.size, 0),
    [selectedItems],
  );
  const enabled = useMemo(() => {
    const applies = (action: ItemAction) =>
      eligibility(selectedItems, action, uploading, runIds).ids.length > 0;
    return {
      upload: applies('upload'),
      removeFromPhone: applies('removeFromPhone'),
      removeFromCloud: applies('removeFromCloud'),
      exportToPhone: applies('exportToPhone'),
      deleteFromBoth: applies('deleteFromBoth'),
    };
  }, [selectedItems, uploading, runIds]);

  async function importMedia() {
    if (busy) return;
    setBusy(true);
    try {
      const uris = await pickMedia();
      if (!uris.length) return;
      const result = await importLibraryMedia(uris, folder?.id);
      await refresh();
      toast(importSummary(result));
      if (result.stored.length) setOriginals(result.stored);
    } catch (error) {
      toast(errorText(error, 'The file could not be imported.'));
    } finally {
      setBusy(false);
    }
  }

  async function deletePickedOriginals() {
    const uris = originals!;
    setOriginals(null);
    try {
      const result = await deleteOriginals(uris);
      toast(result ? deleteSummary(result) : 'Originals kept');
    } catch (error) {
      toast(errorText(error, 'The originals could not be deleted.'));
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

  // Runs an action on the selection: its message, when it returns one, is toasted, the selection ends and the gallery reloads.
  async function perform(work: () => Promise<string | void>) {
    setBusy(true);
    try {
      const result = await work();
      if (result) toast(result);
      setSelected(new Set());
      await refresh();
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    } finally {
      setBusy(false);
    }
  }

  function runAction(
    action: ItemAction,
    ids: string[],
    spaceKey: string | null = null,
  ) {
    setPending(null);
    return perform(async () => {
      const { message: result } = await runItemAction(action, ids, spaceKey);
      if (action === 'upload') setUpload(await uploadStatus());
      return result;
    });
  }

  const editFolders = useFolderEdit(refresh);
  const {
    chooseFolder,
    chooseMoveTarget,
    sheet: addToFolderSheet,
  } = useAddToFolder(() => {
    setSelected(new Set());
    refresh();
  }, refresh);

  function requestAction(action: BarAction) {
    if (action === 'addToFolder') {
      chooseFolder([...selected]);
      return;
    }
    if (action === 'moveToFolder') {
      chooseMoveTarget([...selected], folder!.id);
      return;
    }
    if (action === 'removeFromFolder') {
      const ids = [...selected];
      perform(() =>
        editFolders(
          { kind: 'remove', source: folder!.id, ids },
          `${countText(ids.length)} removed from ${folder!.name}`,
        ),
      );
      return;
    }
    // The native call skips Cloud only items, so the toast counts them.
    if (action === 'exportToPhone') {
      runAction(action, [...selected]);
      return;
    }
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
  const longPress = useRef<(id: string) => void>(() => undefined);
  longPress.current = id => {
    if (!selecting) Vibration.vibrate(HAPTIC_MS);
    setSelected(previous =>
      previous.has(id) ? previous : new Set(previous).add(id),
    );
  };
  const onTileLongPress = useCallback(
    (id: string) => longPress.current(id),
    [],
  );

  // The grid's rows start below the list header and scroll with the list.
  function tileIndexAt(x: number, y: number) {
    const stride = edge + TILE_GAP;
    const column = Math.min(Math.max(Math.floor(x / stride), 0), columns - 1);
    const row = Math.floor(
      (y + scrollY.current - headerHeight.current) / stride,
    );
    return row * columns + column;
  }

  // The gestures are built once and call the handlers of the latest render.
  const gridHandlers = {
    pinch(scale: number) {
      const next = columnsAfterPinch(columns, scale);
      if (next === columns) return;
      scrollY.current = 0;
      setColumns(next);
      savePreferences({ galleryColumns: next }).catch(() => undefined);
    },
    dragStart(x: number, y: number) {
      const anchor = tileIndexAt(x, y);
      drag.current = { base: [...selected], anchor, last: anchor };
    },
    dragMove(x: number, y: number) {
      const current = tileIndexAt(x, y);
      if (!drag.current || current === drag.current.last) return;
      drag.current.last = current;
      setSelected(
        new Set(
          dragSelection(
            drag.current.base,
            filtered.map(item => item.id),
            drag.current.anchor,
            current,
          ),
        ),
      );
    },
  };
  const gridGestures = useRef(gridHandlers);
  gridGestures.current = gridHandlers;
  const gridGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Pinch()
          .runOnJS(true)
          .onEnd((event, success) => {
            if (success) gridGestures.current.pinch(event.scale);
          }),
        Gesture.Pan()
          .runOnJS(true)
          .maxPointers(1)
          .activateAfterLongPress(DRAG_SELECT_DELAY_MS)
          .onStart(event => gridGestures.current.dragStart(event.x, event.y))
          .onUpdate(event => gridGestures.current.dragMove(event.x, event.y)),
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
          rotation={item.rotation}
          fetchThumb={needsCloudThumbnail(item)}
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
    !uploading && !selecting && scoped.some(item => item.state === 'onPhone');

  return (
    <View style={styles.root}>
      {selecting ? (
        <SelectionBar
          title={`${selected.size} selected · ${formatBytes(selectedSize)}`}
          onClear={() => setSelected(new Set())}
          onSelectAll={() => {
            Vibration.vibrate(HAPTIC_MS);
            setSelected(
              previous =>
                new Set([...previous, ...filtered.map(item => item.id)]),
            );
          }}
        />
      ) : (
        <AppBar
          title={galleryTitle(scope, folder)}
          onBack={onBack}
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
                      scoped
                        .filter(item => item.state === 'onPhone')
                        .map(item => item.id),
                    )
                  }
                />
              ) : null}
              {scope.kind === 'favourites' ? null : (
                <IconButton
                  icon="plus"
                  label="Add media"
                  disabled={busy}
                  onPress={importMedia}
                />
              )}
              {folder ? (
                <IconButton
                  icon="more"
                  label="Folder options"
                  onPress={() => setMenuOpen(true)}
                />
              ) : null}
            </>
          }
        />
      )}
      <View style={styles.filters}>
        <View style={styles.segments}>
          <SegmentedControl
            options={typeOptions}
            value={view.type}
            onChange={type => changeView({ type })}
          />
        </View>
        <IconButton
          icon="filter"
          label="Filter by state"
          color={view.state === 'any' ? undefined : colors.accent}
          onPress={() => setStateOpen(true)}
        />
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
        <GestureDetector gesture={gridGesture}>
          <View style={styles.grid}>
            <FlatList
              key={columns}
              data={filtered}
              keyExtractor={item => item.id}
              numColumns={columns}
              renderItem={renderItem}
              columnWrapperStyle={styles.column}
              contentContainerStyle={[
                styles.content,
                {
                  paddingBottom: selecting
                    ? space.sm
                    : insets.bottom + space.xl,
                },
              ]}
              initialNumToRender={columns * 8}
              windowSize={7}
              removeClippedSubviews
              onScroll={event => {
                scrollY.current = event.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              ListHeaderComponent={
                <View
                  onLayout={event => {
                    headerHeight.current = event.nativeEvent.layout.height;
                  }}
                >
                  {view.sort === 'custom' && filtered.length ? (
                    <CustomOrderPanel
                      hint="Move items without changing the order of hidden media."
                      items={filtered}
                      onMove={moveCustomItem}
                    />
                  ) : null}
                </View>
              }
              ListEmptyComponent={
                scoped.length ? (
                  <EmptyState
                    icon={view.type === 'video' ? 'video' : 'photo'}
                    title={
                      view.state === 'any'
                        ? `No ${view.type === 'video' ? 'videos' : 'photos'}`
                        : 'No items match'
                    }
                  />
                ) : scope.kind === 'favourites' ? (
                  <EmptyState icon="heart" title="No favourites yet" />
                ) : (
                  <EmptyState
                    icon={folder ? 'folder' : 'photo'}
                    title={
                      folder
                        ? 'This folder is empty'
                        : 'No photos or videos yet'
                    }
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
          </View>
        </GestureDetector>
      )}
      {selecting ? (
        <ActionBar
          enabled={enabled}
          inFolder={folder !== null}
          busy={busy}
          onAction={requestAction}
        />
      ) : null}
      <OptionSheet
        visible={sortOpen}
        title="Arrange"
        options={sortOptions}
        value={view.sort}
        onSelect={sort => changeView({ sort })}
        onClose={() => setSortOpen(false)}
      />
      <OptionSheet
        visible={stateOpen}
        title="State"
        options={stateOptions}
        value={view.state}
        onSelect={state => changeView({ state })}
        onClose={() => setStateOpen(false)}
      />
      {uploadTargetSheet}
      {addToFolderSheet}
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        <ListRow
          title="Rename folder"
          onPress={() => {
            setMenuOpen(false);
            setRenaming(true);
          }}
        />
        {folder?.itemIds.length === 0 ? (
          <ListRow
            title="Delete folder"
            destructive
            onPress={() => {
              setMenuOpen(false);
              setDeleting(true);
            }}
          />
        ) : null}
      </Sheet>
      <FolderNameDialog
        visible={renaming}
        title="Rename folder"
        confirmLabel="Save"
        initialName={folder?.name}
        onSubmit={async name => {
          await renameFolder(folder!.id, name);
          setRenaming(false);
          await refresh();
        }}
        onClose={() => setRenaming(false)}
      />
      <Dialog
        visible={deleting}
        title="Delete this folder?"
        message="The folder is removed. Your photos and videos are not affected."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={async () => {
          setDeleting(false);
          try {
            await deleteFolder(folder!.id);
            onBack();
          } catch (error) {
            toast(errorText(error, 'Try again.'));
          }
        }}
        onClose={() => setDeleting(false)}
      />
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
        visible={originals !== null}
        title={`Delete ${originalsText(
          originals?.length ?? 0,
        )} from your phone?`}
        message="Your copies stay in HushVault. Android asks you to confirm."
        confirmLabel="Delete"
        cancelLabel="Keep"
        destructive
        onConfirm={deletePickedOriginals}
        onClose={() => setOriginals(null)}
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
    grid: { flex: 1 },
    content: { flexGrow: 1 },
    column: { gap: TILE_GAP, marginBottom: TILE_GAP },
  });
