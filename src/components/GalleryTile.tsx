import React, { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckMark } from './CheckMark';
import { Icon } from './Icon';
import { ItemStatus, StatusMark } from './StatusMark';
import { useStyles, useTheme } from './useTheme';
import { needsCloudThumbnail, useThumbnailUri } from './useThumbnailUri';
import { formatDuration } from '../domain/formatDuration';
import { Rotation, rotationStyle } from '../domain/rotation';
import type { LibraryItem } from '../platform/localLibrary';
import { useUploadMark, useUploadPercent } from '../platform/uploadStatusStore';
import { Colors, media, space, typography } from '../theme';

export const TILE_GAP = 2;

const KIND_LABELS = { photo: 'Photo', video: 'Video', document: 'Document' };

/** The props of a tile that come from the item alone. */
export function itemTileProps(item: LibraryItem) {
  return {
    id: item.id,
    label: `${KIND_LABELS[item.kind]}: ${item.name}`,
    kind: item.kind,
    thumbUri: item.thumbUri,
    rotation: item.rotation,
    fetchThumb: needsCloudThumbnail(item),
    badge:
      item.kind === 'video' && item.durationMs !== undefined
        ? formatDuration(item.durationMs)
        : item.kind === 'document'
        ? 'PDF'
        : null,
  };
}

type Props = {
  id: string;
  /** Read aloud only; tiles show no names. */
  label: string;
  kind: LibraryItem['kind'];
  thumbUri: string | null;
  rotation: Rotation;
  /** A Cloud only item without a thumbnail on the phone fetches it from the cloud. */
  fetchThumb: boolean;
  /** Shown on the tile: a video's length, or PDF. */
  badge: string | null;
  /** The mark of an item that is not in a running upload. */
  status: ItemStatus | null;
  selecting: boolean;
  selected: boolean;
  /** Width and height in dp. */
  edge: number;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
};

// Props are primitives, and the tile reads its own upload mark, so a progress tick re-renders only the tile it changes.
export const GalleryTile = memo(function Tile({
  id,
  label,
  kind,
  thumbUri,
  rotation,
  fetchThumb,
  badge,
  status,
  selecting,
  selected,
  edge,
  onPress,
  onLongPress,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  // The tile mounts as it scrolls into view, so thumbnails load on demand.
  const uri = useThumbnailUri(id, thumbUri, fetchThumb);
  const upload = useUploadMark(id);
  const percent = useUploadPercent(id);
  // A sent item is already in the cloud while the library may still list it as Phone only.
  const shown = upload === 'sent' ? 'uploaded' : upload ?? status;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selecting ? { selected } : undefined}
      onPress={() => onPress(id)}
      onLongPress={() => onLongPress(id)}
      style={[styles.tile, { width: edge, height: edge }]}
    >
      <View style={[styles.frame, selected && styles.inset]}>
        {uri ? (
          <Image
            source={{ uri }}
            resizeMode="cover"
            resizeMethod="resize"
            style={[styles.image, rotationStyle(rotation)]}
          />
        ) : (
          <View style={styles.placeholder}>
            <Icon
              name={
                kind === 'video'
                  ? 'video'
                  : kind === 'document'
                  ? 'document'
                  : 'photo'
              }
              size={28}
              color={colors.textFaint}
            />
          </View>
        )}
      </View>
      {shown ? (
        <View style={styles.status}>
          <StatusMark status={shown} />
          {shown === 'uploading' && percent !== null ? (
            <Text style={styles.percent}>{`${percent}%`}</Text>
          ) : null}
        </View>
      ) : null}
      {badge !== null ? <Text style={styles.duration}>{badge}</Text> : null}
      {selecting ? (
        <View style={styles.check}>
          <CheckMark checked={selected} />
        </View>
      ) : null}
    </Pressable>
  );
});

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    tile: { backgroundColor: c.surface },
    frame: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
    inset: { margin: space.sm, borderRadius: space.xs, opacity: 0.8 },
    image: { width: '100%', height: '100%' },
    placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    status: {
      position: 'absolute',
      left: space.xs,
      bottom: space.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
    },
    percent: {
      ...typography.caption,
      color: media.foreground,
      paddingHorizontal: space.xs,
      borderRadius: space.sm,
      backgroundColor: media.shade,
      overflow: 'hidden',
    },
    duration: {
      ...typography.caption,
      position: 'absolute',
      right: space.xs,
      bottom: space.xs,
      color: media.foreground,
      paddingHorizontal: space.xs,
      borderRadius: space.xs,
      backgroundColor: media.shade,
      overflow: 'hidden',
    },
    check: { position: 'absolute', left: space.xs, top: space.xs },
  });
