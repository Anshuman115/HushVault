import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  FlatList,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar } from '../components/AppBar';
import { EmptyState } from '../components/EmptyState';
import { GalleryTile } from '../components/GalleryTile';
import { Icon } from '../components/Icon';
import { ListRow } from '../components/ListRow';
import { ListSection } from '../components/ListSection';
import { needsCloudThumbnail } from '../components/useThumbnailUri';
import { useStyles, useTheme } from '../components/useTheme';
import { countText } from '../domain/itemActions';
import { GalleryScope } from '../domain/galleryView';
import { searchLibrary } from '../domain/search';
import {
  LibraryFolder,
  LibraryItem,
  listLibrary,
} from '../platform/localLibrary';
import { Colors, space, typography } from '../theme';

type Props = {
  onBack: () => void;
  onOpenFolder: (scope: GalleryScope) => void;
  onOpenItem: (id: string, ids: string[]) => void;
};

const TILE_GAP = 2;
const COLUMNS = 3;
const noop = () => undefined;

/** Finds folders and items by name as the user types. */
export function SearchScreen({ onBack, onOpenFolder, onOpenItem }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const edge = Math.floor((width - TILE_GAP * (COLUMNS - 1)) / COLUMNS);
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState<{
    items: LibraryItem[];
    folders: LibraryFolder[];
  }>({ items: [], folders: [] });

  useFocusEffect(
    useCallback(() => {
      listLibrary().then(setLibrary).catch(noop);
    }, []),
  );

  const found = useMemo(
    () => searchLibrary(query, library.items, library.folders),
    [query, library],
  );
  const ids = useMemo(() => found.items.map(item => item.id), [found]);
  const hasResults = found.folders.length > 0 || found.items.length > 0;

  return (
    <View style={styles.root}>
      <AppBar
        onBack={onBack}
        field={
          <TextInput
            autoFocus
            accessibilityLabel="Search folders and items"
            placeholder="Search folders and items"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.accent}
            value={query}
            onChangeText={setQuery}
            style={styles.input}
          />
        }
      />
      {query.trim() && !hasResults ? (
        <EmptyState icon="search" title="No matches" />
      ) : (
        <FlatList
          data={found.items}
          keyExtractor={item => item.id}
          numColumns={COLUMNS}
          columnWrapperStyle={styles.row}
          contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              {found.folders.length ? (
                <ListSection title="Folders">
                  {found.folders.map(folder => (
                    <ListRow
                      key={folder.id}
                      title={folder.name}
                      secondary={countText(folder.itemIds.length)}
                      leading={<Icon name="folder" color={colors.textMuted} />}
                      onPress={() =>
                        onOpenFolder({ kind: 'folder', id: folder.id })
                      }
                    />
                  ))}
                </ListSection>
              ) : null}
              {found.items.length ? (
                <ListSection title="Items">{[]}</ListSection>
              ) : null}
            </>
          }
          renderItem={({ item }) => (
            <GalleryTile
              id={item.id}
              label={`${item.kind === 'video' ? 'Video' : 'Photo'}: ${
                item.name
              }`}
              kind={item.kind}
              thumbUri={item.thumbUri}
              rotation={item.rotation}
              fetchThumb={needsCloudThumbnail(item)}
              durationMs={
                item.kind === 'video' && item.durationMs !== undefined
                  ? item.durationMs
                  : null
              }
              status={null}
              percent={null}
              selecting={false}
              selected={false}
              edge={edge}
              onPress={id => onOpenItem(id, ids)}
              onLongPress={noop}
            />
          )}
        />
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background },
    input: { ...typography.body, flex: 1, color: c.text },
    row: { gap: TILE_GAP, marginBottom: TILE_GAP },
  });
