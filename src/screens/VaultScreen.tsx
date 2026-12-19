import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BackHandler,
  FlatList,
  FlatListProps,
  RefreshControl,
  StyleSheet,
  Text,
  Vibration,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar, BarAction } from '../components/ActionBar';
import { AppBar } from '../components/AppBar';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { FolderNameDialog } from '../components/FolderNameDialog';
import {
  GalleryTile,
  TILE_GAP,
  itemTileProps,
} from '../components/GalleryTile';
import { IconButton } from '../components/IconButton';
import { ListRow } from '../components/ListRow';
import { LoadingState } from '../components/LoadingState';
import { OptionSheet } from '../components/OptionSheet';
import { JobStrip } from '../components/JobStrip';
import { ProgressStrip } from '../components/ProgressStrip';
import { SegmentedControl } from '../components/SegmentedControl';
import { SelectionBar } from '../components/SelectionBar';
import { Sheet } from '../components/Sheet';
import {
  LiftedTile,
  ReorderSlot,
  useTileReorder,
} from '../components/TileReorder';
import { useToast } from '../components/Toast';
import { useAddToFolder } from '../components/useAddToFolder';
import { useFolderEdit } from '../components/useFolderEdit';
import { useRunItemAction } from '../components/useRunItemAction';
import { useImportMedia } from '../components/useImportMedia';
import { useUploadTarget } from '../components/useUploadTarget';
import { useStyles, useTheme } from '../components/useTheme';
import { dragSelection } from '../domain/dragSelection';
import { formatBytes } from '../domain/formatBytes';
import { columnsAfterPinch, GalleryColumns } from '../domain/galleryColumns';
import {
  GallerySort,
  gridIndexAt,
  reorderVisible,
  seededOrder,
  sortItems,
} from '../domain/galleryOrder';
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
import { JobName, jobOf } from '../domain/jobProgress';
import { uploadSummary } from '../domain/uploadSummary';
import {
  acknowledgeUpload,
  cancelUpload,
  UploadStatus,
  uploadStatus,
} from '../platform/cloudVault';
import {
  setUploadStatus,
  useUploadStatus,
} from '../platform/uploadStatusStore';
import {
  getLibrary,
  loadLibrary,
  useLibraryError,
  useLibraryFolders,
  useLibraryItems,
  useLibraryLoaded,
  useLibraryOrder,
} from '../platform/libraryStore';
import {
  deleteFolder,
  LibraryFolder,
  LibraryItem,
  renameFolder,
  setLibraryOrder,
} from '../platform/localLibrary';
import {
  currentPreferences,
  saveGalleryView,
  savePreferences,
} from '../platform/preferences';
import type { RootStackParamList } from '../navigation/types';
import { Colors, size, space, typography } from '../theme';
import { errorText } from '../domain/errorText';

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

const HAPTIC_MS = 10;

function tick() {
  Vibration.vibrate(HAPTIC_MS);
}
// Just after a tile's own long press (500 ms), which starts the selection the drag then extends.
const DRAG_SELECT_DELAY_MS = 600;

const typeOptions: Array<{ label: string; value: TypeFilter }> = [
  { label: 'All', value: 'all' },
  { label: 'Photos', value: 'photo' },
  { label: 'Videos', value: 'video' },
  { label: 'Documents', value: 'document' },
];

const emptyNouns: Record<TypeFilter, string> = {
  all: 'items',
  photo: 'photos',
  video: 'videos',
  document: 'documents',
};

const stateOptions: Array<{ label: string; value: StateFilter }> = [
  { label: 'Any', value: 'any' },
  { label: 'Phone only', value: 'onPhone' },
  { label: 'Phone and cloud', value: 'uploaded' },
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

type ResetSort = Exclude<GallerySort, 'custom'>;
const resetOptions = sortOptions.filter(
  (option): option is { label: string; value: ResetSort } =>
    option.value !== 'custom',
);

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

function UploadStrip() {
  const upload = useUploadStatus(({ status }) => status);
  if (!upload?.running) return null;
  return (
    <ProgressStrip
      label={`Uploading ${Math.min(
        upload.doneItems + 1,
        upload.totalItems,
      )} of ${upload.totalItems}`}
      value={
        upload.totalBytes > 0 ? upload.sentBytes / upload.totalBytes : undefined
      }
      cancelLabel="Cancel upload"
      onCancel={() => cancelUpload()}
    />
  );
}

/** The gallery of All items, of the favourites or of one folder. */
export function VaultScreen({ scope, onBack, onOpen }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const runItemAction = useRunItemAction();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { chooseTarget, sheet: uploadTargetSheet } = useUploadTarget(() =>
    navigation.navigate('StorageSpaces'),
  );
  const [columns, setColumns] = useState<GalleryColumns>(
    () => currentPreferences().galleryColumns,
  );
  const edge = Math.floor((width - TILE_GAP * (columns - 1)) / columns);
  const items = useLibraryItems();
  const folders = useLibraryFolders();
  const customOrder = useLibraryOrder();
  const loaded = useLibraryLoaded();
  const loadError = useLibraryError();
  const scopeKey = viewKey(scope);
  const [view, setView] = useState<GalleryView>(
    () => currentPreferences().galleryViews[scopeKey] ?? DEFAULT_VIEW,
  );
  const custom = view.sort === 'custom';
  const [refreshing, setRefreshing] = useState(false);
  const [acting, setBusy] = useState(false);
  // A job over several items shows its progress; one item finishes too fast for a strip.
  const [job, setJob] = useState<JobName | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [stateOpen, setStateOpen] = useState(false);
  // Reset order: choosing the ordering, then the confirmation for it.
  const [resetChoosing, setResetChoosing] = useState(false);
  const [resetting, setResetting] = useState<ResetSort | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const uploading = useUploadStatus(({ status }) => status?.running ?? false);
  const runIds = useUploadStatus(state => state.runIds);
  const selecting = selected.size > 0;
  const scrollY = useRef(0);
  const list = useRef<FlatList<LibraryItem>>(null);
  // The index of the first item in view, which stays in view when the columns change.
  const topIndex = useRef(0);
  const keepIndex = useRef<number | null>(null);
  const drag = useRef<{ base: string[]; anchor: number; last: number } | null>(
    null,
  );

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

  // Only a pull on the grid shows the spinner; the items change through the store's events.
  const pullToRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadLibrary();
      const { error } = getLibrary();
      if (error) toast(error);
    } finally {
      setRefreshing(false);
    }
  }, [toast]);

  // The summary of a run that ended is kept natively until it is shown once here.
  const showFinishedUpload = useCallback(
    async (finished: UploadStatus) => {
      const summary = uploadSummary(finished);
      if (finished.error || finished.noRoom.length)
        setMessage({ title: 'Upload not finished', message: summary });
      else toast(summary);
      await acknowledgeUpload();
    },
    [toast],
  );

  useFocusEffect(
    useCallback(() => {
      uploadStatus().then(next => {
        setUploadStatus(next);
        if (!next.running && uploadSummary(next)) showFinishedUpload(next);
      });
    }, [showFinishedUpload]),
  );

  // The upload runs in a native job that outlives this screen, so progress is read from it.
  useEffect(() => {
    if (!uploading) return undefined;
    let active = true;
    const timer = setInterval(async () => {
      const next = await uploadStatus();
      if (!active) return;
      setUploadStatus(next);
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
  const {
    importMedia,
    importing,
    strip: importStrip,
    dialog: importDialog,
  } = useImportMedia(folder?.id);
  const busy = acting || importing;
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

  async function saveCustomOrder(order: string[]) {
    try {
      await setLibraryOrder(order);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
  }

  // With no custom order saved yet, Custom starts from the order on screen.
  function chooseSort(sort: GallerySort) {
    changeView({ sort });
    if (sort !== 'custom') return;
    const seeded = seededOrder(
      customOrder,
      items.map(item => item.id),
      filtered.map(item => item.id),
    );
    if (seeded) saveCustomOrder(seeded);
  }

  function resetOrder(sort: ResetSort) {
    setResetting(null);
    return saveCustomOrder(
      reorderVisible(
        customOrder,
        sortItems(filtered, sort).map(item => item.id),
      ),
    );
  }

  // Runs an action on the selection: its message, when it returns one, is toasted and the selection ends.
  async function perform(work: () => Promise<string | void>) {
    setBusy(true);
    try {
      const result = await work();
      if (result) toast(result);
      setSelected(new Set());
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    } finally {
      setJob(null);
      setBusy(false);
    }
  }

  function runAction(
    action: ItemAction,
    ids: string[],
    spaceKey: string | null = null,
  ) {
    setPending(null);
    if (ids.length > 1) setJob(jobOf(action));
    return perform(async () => {
      const { message: result } = await runItemAction(action, ids, spaceKey);
      if (action === 'upload') setUploadStatus(await uploadStatus());
      return result;
    });
  }

  const editFolders = useFolderEdit();
  const {
    chooseFolder,
    chooseMoveTarget,
    sheet: addToFolderSheet,
  } = useAddToFolder(() => setSelected(new Set()));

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
        ...confirmation(
          action,
          result.ids.length,
          skipped,
          selectedItems
            .filter(item => result.ids.includes(item.id))
            .map(item => item.state),
        ),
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
  const selectItem = (id: string) =>
    setSelected(previous =>
      previous.has(id) ? previous : new Set(previous).add(id),
    );
  // In Custom sort the long press belongs to the reorder gesture, which selects the tile if it is not moved.
  longPress.current = id => {
    if (custom) return;
    if (!selecting) tick();
    selectItem(id);
  };
  const onTileLongPress = useCallback(
    (id: string) => longPress.current(id),
    [],
  );

  const filteredIds = useMemo(() => filtered.map(item => item.id), [filtered]);
  const reorder = useTileReorder({
    enabled: custom,
    ids: filteredIds,
    columns,
    edge,
    list,
    scrollY,
    onTick: tick,
    onHold: selectItem,
    onReorder: ids => saveCustomOrder(reorderVisible(customOrder, ids)),
  });

  // The grid's rows scroll with the list.
  function tileIndexAt(x: number, y: number) {
    return gridIndexAt(x, y + scrollY.current, columns, edge + TILE_GAP);
  }

  // The gestures are built once and call the handlers of the latest render.
  const gridHandlers = {
    pinch(scale: number) {
      const next = columnsAfterPinch(columns, scale);
      if (next === columns) return;
      keepIndex.current = topIndex.current;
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
          .enabled(!custom)
          .maxPointers(1)
          .activateAfterLongPress(DRAG_SELECT_DELAY_MS)
          .onStart(event => gridGestures.current.dragStart(event.x, event.y))
          .onUpdate(event => gridGestures.current.dragMove(event.x, event.y)),
        reorder.gesture,
      ),
    [custom, reorder.gesture],
  );

  // The grid remounts for a new column count; its rows then start where the kept item now is.
  useEffect(() => {
    if (keepIndex.current === null) return;
    list.current?.scrollToIndex({
      index: Math.floor(keepIndex.current / columns),
      animated: false,
    });
    keepIndex.current = null;
  }, [columns]);

  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: Parameters<
      NonNullable<FlatListProps<LibraryItem>['onViewableItemsChanged']>
    >[0]) => {
      topIndex.current = viewableItems[0]?.index ?? topIndex.current;
    },
  ).current;

  const tile = useCallback(
    (item: LibraryItem) => (
      <GalleryTile
        {...itemTileProps(item)}
        status={
          item.state === 'onPhone' || item.state === 'cloudOnly'
            ? item.state
            : null
        }
        selecting={selecting}
        selected={selected.has(item.id)}
        edge={edge}
        onPress={onTilePress}
        onLongPress={onTileLongPress}
      />
    ),
    [selecting, selected, edge, onTilePress, onTileLongPress],
  );
  const renderItem = useCallback(
    ({ item, index }: { item: LibraryItem; index: number }) =>
      custom ? (
        <ReorderSlot
          index={index}
          columns={columns}
          stride={edge + TILE_GAP}
          motion={reorder.motion}
        >
          {tile(item)}
        </ReorderSlot>
      ) : (
        tile(item)
      ),
    [custom, columns, edge, reorder.motion, tile],
  );
  const liftedItem = reorder.liftedId
    ? filtered.find(item => item.id === reorder.liftedId)
    : undefined;

  const canUploadAll =
    !uploading && !selecting && scoped.some(item => item.state === 'onPhone');

  return (
    <View style={styles.root}>
      {selecting ? (
        <SelectionBar
          title={`${selected.size} selected · ${formatBytes(selectedSize)}`}
          onClear={() => setSelected(new Set())}
          onSelectAll={() => {
            tick();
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
                    chooseTarget(
                      () =>
                        runAction(
                          'upload',
                          scoped
                            .filter(item => item.state === 'onPhone')
                            .map(item => item.id),
                        ),
                      true,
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
      {custom ? (
        <View style={styles.hintRow}>
          <Text style={styles.hint}>Hold and drag to reorder</Text>
          <Button
            variant="text"
            label="Reset"
            onPress={() => setResetChoosing(true)}
          />
        </View>
      ) : null}
      <UploadStrip />
      {job ? <JobStrip key={job} job={job} /> : null}
      {importStrip}
      {!loaded ? (
        loadError ? (
          <ErrorState message={loadError} onRetry={loadLibrary} />
        ) : (
          <LoadingState />
        )
      ) : (
        <GestureDetector gesture={gridGesture}>
          <View style={styles.grid} onLayout={reorder.onLayout}>
            <FlatList
              ref={list}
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
              onViewableItemsChanged={onViewableItemsChanged}
              getItemLayout={(_, row) => ({
                length: edge + TILE_GAP,
                offset: (edge + TILE_GAP) * row,
                index: row,
              })}
              onScroll={event => {
                scrollY.current = event.nativeEvent.contentOffset.y;
              }}
              onContentSizeChange={reorder.onContentSizeChange}
              scrollEventThrottle={16}
              ListEmptyComponent={
                scoped.length ? (
                  <EmptyState
                    icon={view.type === 'all' ? 'photo' : view.type}
                    title={
                      view.state === 'any'
                        ? `No ${emptyNouns[view.type]}`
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
                        : 'No photos, videos or PDFs yet'
                    }
                    action={{
                      label: 'Add photos, videos and PDFs',
                      onPress: importMedia,
                    }}
                  />
                )
              }
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={pullToRefresh}
                  colors={[colors.accent]}
                  progressBackgroundColor={colors.surfaceRaised}
                />
              }
            />
            {liftedItem ? (
              <LiftedTile motion={reorder.motion} edge={edge}>
                {tile(liftedItem)}
              </LiftedTile>
            ) : null}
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
        onSelect={chooseSort}
        onClose={() => setSortOpen(false)}
      />
      <OptionSheet
        visible={resetChoosing}
        title="Reset custom order to"
        options={resetOptions}
        onSelect={setResetting}
        onClose={() => setResetChoosing(false)}
      />
      <Dialog
        visible={resetting !== null}
        title="Reset the custom order?"
        confirmLabel="Reset"
        cancelLabel="Cancel"
        onConfirm={() => resetOrder(resetting!)}
        onClose={() => setResetting(null)}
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
      {importDialog}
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
    hintRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: space.lg,
      paddingRight: space.xs,
    },
    hint: { ...typography.caption, color: c.textMuted },
    grid: { flex: 1 },
    content: { flexGrow: 1 },
    column: { gap: TILE_GAP, marginBottom: TILE_GAP },
  });
