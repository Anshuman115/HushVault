import React, { memo, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckMark } from './CheckMark';
import { Icon } from './Icon';
import { ItemStatus, StatusMark } from './StatusMark';
import { useStyles, useTheme } from './useTheme';
import { formatDuration } from '../domain/formatDuration';
import { loadThumbnail } from '../platform/cloudVault';
import { Colors, media, space, typography } from '../theme';

type Props = {
  id: string;
  /** Read aloud only; tiles show no names. */
  label: string;
  kind: 'photo' | 'video';
  thumbUri: string | null;
  /** A Cloud only item without a thumbnail on the phone fetches it from the cloud. */
  fetchThumb: boolean;
  durationMs: number | null;
  status: ItemStatus | null;
  /** Percent of the item being uploaded. */
  percent: number | null;
  selecting: boolean;
  selected: boolean;
  /** Width and height in dp. */
  edge: number;
  onPress: (id: string) => void;
  onLongPress: (id: string) => void;
};

// Props are primitives so an upload progress tick re-renders only the tile it changes.
export const GalleryTile = memo(function GalleryTile({
  id,
  label,
  kind,
  thumbUri,
  fetchThumb,
  durationMs,
  status,
  percent,
  selecting,
  selected,
  edge,
  onPress,
  onLongPress,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [fetchedUri, setFetchedUri] = useState<string | null>(null);
  const uri = thumbUri ?? fetchedUri;
  // The tile mounts as it scrolls into view, so thumbnails load on demand.
  useEffect(() => {
    if (!fetchThumb) return;
    loadThumbnail(id).then(setFetchedUri, () => undefined);
  }, [fetchThumb, id]);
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
            style={styles.image}
          />
        ) : (
          <View style={styles.placeholder}>
            <Icon
              name={kind === 'video' ? 'video' : 'photo'}
              size={28}
              color={colors.textFaint}
            />
          </View>
        )}
      </View>
      {status ? (
        <View style={styles.status}>
          <StatusMark status={status} />
          {percent !== null ? (
            <Text style={styles.percent}>{`${percent}%`}</Text>
          ) : null}
        </View>
      ) : null}
      {durationMs !== null ? (
        <Text style={styles.duration}>{formatDuration(durationMs)}</Text>
      ) : null}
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
    frame: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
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
