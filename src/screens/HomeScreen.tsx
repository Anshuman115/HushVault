import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar } from '../components/AppBar';
import { Button } from '../components/Button';
import { CustomOrderPanel } from '../components/CustomOrderPanel';
import { ErrorState } from '../components/ErrorState';
import { FolderNameDialog } from '../components/FolderNameDialog';
import { FolderTile } from '../components/FolderTile';
import { IconButton } from '../components/IconButton';
import { LoadingState } from '../components/LoadingState';
import { OptionSheet } from '../components/OptionSheet';
import { useToast } from '../components/Toast';
import { useImportMedia } from '../components/useImportMedia';
import { useStyles } from '../components/useTheme';
import { arrangeFolders, FolderArrangement } from '../domain/folderOrder';
import { moveId, sortItems } from '../domain/galleryOrder';
import { GalleryScope, viewKey } from '../domain/galleryView';
import {
  loadLibrary,
  useLibraryError,
  useLibraryFolders,
  useLibraryItems,
  useLibraryLoaded,
} from '../platform/libraryStore';
import {
  createFolder,
  LibraryItem,
  setFolderOrder,
} from '../platform/localLibrary';
import { loadPreferences, savePreferences } from '../platform/preferences';
import { Colors, space, typography } from '../theme';
import { errorText } from '../domain/errorText';

type Props = {
  onSearch: () => void;
  onSettings: () => void;
  onOpen: (scope: GalleryScope) => void;
};

type Tile = {
  scope: GalleryScope;
  name: string;
  count: number;
  cover: LibraryItem | null;
};

const arrangeOptions: Array<{ label: string; value: FolderArrangement }> = [
  { label: 'Name', value: 'name' },
  { label: 'Newest', value: 'newest' },
  { label: 'Most items', value: 'items' },
  { label: 'Custom', value: 'custom' },
];

const WIDE_SCREEN_DP = 600;
const GAP = space.lg;

/** The folders as a grid, with All items and Favourites first. */
export function HomeScreen({ onSearch, onSettings, onOpen }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const styles = useStyles(makeStyles);
  const columns = width >= WIDE_SCREEN_DP ? 4 : 2;
  const edge = Math.floor((width - GAP * (columns + 1)) / columns);
  const items = useLibraryItems();
  const folders = useLibraryFolders();
  const loaded = useLibraryLoaded();
  const loadError = useLibraryError();
  const [creating, setCreating] = useState(false);
  const [arrangement, setArrangement] = useState<FolderArrangement>('custom');
  const [arranging, setArranging] = useState(false);
  const [reordering, setReordering] = useState(false);
  const toast = useToast();
  const { importMedia, importing, strip, dialog } = useImportMedia(
    undefined,
    () => onOpen({ kind: 'all' }),
  );

  useEffect(() => {
    loadPreferences().then(preferences =>
      setArrangement(preferences.folderArrangement),
    );
  }, []);

  function arrange(next: FolderArrangement) {
    setArrangement(next);
    setReordering(next === 'custom');
    savePreferences({ folderArrangement: next }).catch(() => undefined);
  }

  async function moveFolder(id: string, direction: -1 | 1) {
    const ids = moveId(
      folders.map(folder => folder.id),
      id,
      direction,
    );
    if (!ids) return;
    try {
      await setFolderOrder(ids);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
  }

  const tiles = useMemo((): Tile[] => {
    if (!loaded) return [];
    const newest = (candidates: LibraryItem[]) =>
      sortItems(candidates, 'date-desc')[0] ?? null;
    const byId = new Map(items.map(item => [item.id, item]));
    const folderTiles = folders.map(folder => {
      const members = folder.itemIds.map(id => byId.get(id)!);
      const newestItem = newest(members);
      return {
        scope: { kind: 'folder', id: folder.id } as const,
        name: folder.name,
        count: members.length,
        newest: newestItem,
        cover: (folder.coverId && byId.get(folder.coverId)) || newestItem,
      };
    });
    const favourites = items.filter(item => item.favourite);
    return [
      {
        scope: { kind: 'all' },
        name: 'All items',
        count: items.length,
        cover: newest(items),
      },
      {
        scope: { kind: 'favourites' },
        name: 'Favourites',
        count: favourites.length,
        cover: newest(favourites),
      },
      ...arrangeFolders(folderTiles, arrangement),
    ];
  }, [loaded, items, folders, arrangement]);

  return (
    <View style={styles.root}>
      <AppBar
        title="HushVault"
        trailing={
          <>
            <IconButton icon="search" label="Search" onPress={onSearch} />
            <IconButton
              icon="sort"
              label="Arrange folders"
              onPress={() => setArranging(true)}
            />
            <IconButton
              icon="folderPlus"
              label="New folder"
              onPress={() => setCreating(true)}
            />
            <IconButton icon="settings" label="Settings" onPress={onSettings} />
          </>
        }
      />
      {!loaded ? (
        loadError ? (
          <ErrorState message={loadError} onRetry={loadLibrary} />
        ) : (
          <LoadingState />
        )
      ) : !items.length && !folders.length ? (
        <View style={styles.empty}>
          <Text style={styles.emptyLine}>Your vault is empty</Text>
          <Button
            label="Add photos and videos"
            onPress={importMedia}
            disabled={importing}
          />
        </View>
      ) : (
        <FlatList
          key={columns}
          data={tiles}
          keyExtractor={tile => viewKey(tile.scope)}
          numColumns={columns}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + space.xl },
          ]}
          ListHeaderComponent={
            reordering && folders.length ? (
              <View style={styles.order}>
                <CustomOrderPanel
                  hint="Move folders to set their order."
                  items={folders}
                  onMove={moveFolder}
                  onDone={() => setReordering(false)}
                />
              </View>
            ) : undefined
          }
          renderItem={({ item: tile }) => (
            <FolderTile
              name={tile.name}
              count={tile.count}
              cover={tile.cover}
              edge={edge}
              onPress={() => onOpen(tile.scope)}
            />
          )}
        />
      )}
      {strip}
      {dialog}
      <OptionSheet
        visible={arranging}
        title="Arrange folders"
        options={arrangeOptions}
        value={arrangement}
        onSelect={arrange}
        onClose={() => setArranging(false)}
      />
      <FolderNameDialog
        visible={creating}
        title="New folder"
        confirmLabel="Create"
        onSubmit={async name => {
          await createFolder(name);
          setCreating(false);
        }}
        onClose={() => setCreating(false)}
      />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    content: { padding: GAP },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.lg,
      padding: space.xl,
    },
    emptyLine: { ...typography.body, color: c.textMuted },
    row: { gap: GAP, marginBottom: GAP },
    // The panel pads its own rows, so it cancels the grid's padding.
    order: { marginHorizontal: -GAP },
  });
