import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar } from '../components/AppBar';
import { CustomOrderPanel } from '../components/CustomOrderPanel';
import { ErrorState } from '../components/ErrorState';
import { FolderNameDialog } from '../components/FolderNameDialog';
import { FolderTile } from '../components/FolderTile';
import { IconButton } from '../components/IconButton';
import { LoadingState } from '../components/LoadingState';
import { OptionSheet } from '../components/OptionSheet';
import { useToast } from '../components/Toast';
import { useStyles } from '../components/useTheme';
import { arrangeFolders, FolderArrangement } from '../domain/folderOrder';
import { sortItems } from '../domain/galleryOrder';
import { GalleryScope, viewKey } from '../domain/galleryView';
import {
  createFolder,
  LibraryFolder,
  LibraryItem,
  listLibrary,
  setFolderOrder,
} from '../platform/localLibrary';
import { loadPreferences, savePreferences } from '../platform/preferences';
import { Colors, space } from '../theme';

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

type Library = { items: LibraryItem[]; folders: LibraryFolder[] };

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
  const [library, setLibrary] = useState<Library | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [arrangement, setArrangement] = useState<FolderArrangement>('custom');
  const [arranging, setArranging] = useState(false);
  const [reordering, setReordering] = useState(false);
  const toast = useToast();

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
    const ids = library!.folders.map(folder => folder.id);
    const index = ids.indexOf(id);
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    try {
      await setFolderOrder(ids);
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Try again.');
    }
  }

  const refresh = useCallback(async () => {
    try {
      setLibrary(await listLibrary());
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'The folders could not be read.',
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const tiles = useMemo((): Tile[] => {
    if (!library) return [];
    const newest = (items: LibraryItem[]) =>
      sortItems(items, 'date-desc')[0] ?? null;
    const byId = new Map(library.items.map(item => [item.id, item]));
    const folders = library.folders.map(folder => {
      const items = folder.itemIds.map(id => byId.get(id)!);
      const newestItem = newest(items);
      return {
        scope: { kind: 'folder', id: folder.id } as const,
        name: folder.name,
        count: items.length,
        newest: newestItem,
        cover: (folder.coverId && byId.get(folder.coverId)) || newestItem,
      };
    });
    const favourites = library.items.filter(item => item.favourite);
    return [
      {
        scope: { kind: 'all' },
        name: 'All items',
        count: library.items.length,
        cover: newest(library.items),
      },
      {
        scope: { kind: 'favourites' },
        name: 'Favourites',
        count: favourites.length,
        cover: newest(favourites),
      },
      ...arrangeFolders(folders, arrangement),
    ];
  }, [library, arrangement]);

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
      {loadError ? (
        <ErrorState message={loadError} onRetry={refresh} />
      ) : !library ? (
        <LoadingState />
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
            reordering && library.folders.length ? (
              <View style={styles.order}>
                <CustomOrderPanel
                  hint="Move folders to set their order."
                  items={library.folders}
                  onMove={moveFolder}
                  onDone={() => setReordering(false)}
                />
              </View>
            ) : null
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
          await refresh();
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
    row: { gap: GAP, marginBottom: GAP },
    // The panel pads its own rows, so it cancels the grid's padding.
    order: { marginHorizontal: -GAP },
  });
