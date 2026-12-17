import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar } from '../components/AppBar';
import { ErrorState } from '../components/ErrorState';
import { FolderNameDialog } from '../components/FolderNameDialog';
import { FolderTile } from '../components/FolderTile';
import { IconButton } from '../components/IconButton';
import { LoadingState } from '../components/LoadingState';
import { useStyles } from '../components/useTheme';
import { sortItems } from '../domain/galleryOrder';
import {
  createFolder,
  LibraryFolder,
  LibraryItem,
  listLibrary,
} from '../platform/localLibrary';
import { Colors, space } from '../theme';

type Props = {
  onSettings: () => void;
  /** The id of the folder to open, or null for All items. */
  onOpen: (folderId: string | null) => void;
};

type Library = { items: LibraryItem[]; folders: LibraryFolder[] };

const WIDE_SCREEN_DP = 600;
const GAP = space.lg;

/** The folders as a grid, with All items first. */
export function HomeScreen({ onSettings, onOpen }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const styles = useStyles(makeStyles);
  const columns = width >= WIDE_SCREEN_DP ? 4 : 2;
  const edge = Math.floor((width - GAP * (columns + 1)) / columns);
  const [library, setLibrary] = useState<Library | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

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

  const tiles = useMemo(() => {
    if (!library) return [];
    const newest = (items: LibraryItem[]) =>
      sortItems(items, 'date-desc')[0] ?? null;
    const byId = new Map(library.items.map(item => [item.id, item]));
    return [
      {
        id: null,
        name: 'All items',
        count: library.items.length,
        cover: newest(library.items),
      },
      ...library.folders.map(folder => {
        const items = folder.itemIds.map(id => byId.get(id)!);
        return {
          id: folder.id,
          name: folder.name,
          count: items.length,
          cover: newest(items),
        };
      }),
    ];
  }, [library]);

  return (
    <View style={styles.root}>
      <AppBar
        title="HushVault"
        trailing={
          <>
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
          keyExtractor={tile => tile.id ?? 'all'}
          numColumns={columns}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + space.xl },
          ]}
          renderItem={({ item: tile }) => (
            <FolderTile
              name={tile.name}
              count={tile.count}
              cover={tile.cover}
              edge={edge}
              onPress={() => onOpen(tile.id)}
            />
          )}
        />
      )}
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
  });
