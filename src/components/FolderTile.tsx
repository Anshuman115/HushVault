import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { useStyles, useTheme } from './useTheme';
import { needsCloudThumbnail, useThumbnailUri } from './useThumbnailUri';
import { rotationStyle } from '../domain/rotation';
import { countText } from '../domain/itemActions';
import type { LibraryItem } from '../platform/localLibrary';
import { Colors, radii, space, typography } from '../theme';

type Props = {
  name: string;
  count: number;
  /** The item shown on the tile; null for an empty folder. */
  cover: LibraryItem | null;
  /** Width in dp; the cover is square. */
  edge: number;
  onPress: () => void;
};

export function FolderTile({ name, count, cover, edge, onPress }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const uri = useThumbnailUri(
    cover?.id ?? '',
    cover?.thumbUri ?? null,
    cover !== null && needsCloudThumbnail(cover),
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${countText(count)}`}
      onPress={onPress}
      style={{ width: edge }}
    >
      <View style={[styles.cover, { width: edge, height: edge }]}>
        {uri ? (
          <Image
            source={{ uri }}
            resizeMode="cover"
            resizeMethod="resize"
            style={[styles.image, rotationStyle(cover?.rotation ?? 0)]}
          />
        ) : (
          <Icon name="folder" size={40} color={colors.textFaint} />
        )}
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {name}
      </Text>
      <Text style={styles.count}>{countText(count)}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    cover: {
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      borderRadius: radii.medium,
      backgroundColor: c.surface,
    },
    image: { width: '100%', height: '100%' },
    name: { ...typography.labelLarge, color: c.text, marginTop: space.sm },
    count: { ...typography.caption, color: c.textMuted },
  });
