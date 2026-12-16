import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadThumbnail } from '../platform/cloudVault';
import { LibraryItem } from '../platform/localLibrary';
import { colors, radius, type } from '../theme';
import { Icon } from './Icon';
import { formatBytes } from '../domain/formatBytes';

type Props = {
  item: LibraryItem;
  onPress: () => void;
  index: number;
  columns?: number;
};

export function VaultCard({ item, onPress, index, columns = 3 }: Props) {
  const isVideo = item.kind === 'video';
  const [downloadedThumb, setDownloadedThumb] = useState<string | null>(null);
  const thumbUri = item.thumbUri ?? downloadedThumb;
  const needsThumb =
    !item.thumbUri && item.state === 'cloudOnly' && item.spaceConnected;
  // The card mounts as its tile scrolls into view, so thumbnails load on demand.
  useEffect(() => {
    if (!needsThumb) return;
    loadThumbnail(item.id).then(setDownloadedThumb, () => undefined);
  }, [needsThumb, item.id]);
  const inCloud = item.state !== 'onPhone';
  const stateText = {
    onPhone: 'On phone',
    uploaded: 'Uploaded',
    cloudOnly: 'Cloud only',
  }[item.state];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isVideo ? 'Video' : 'Photo'}: ${item.name}`}
      accessibilityHint={`${formatBytes(item.size)}. ${stateText}. ${
        item.state === 'cloudOnly' ? 'Downloads it.' : 'Opens the preview.'
      }`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.wrap,
        { width: `${100 / columns}%` },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.media}>
        {thumbUri ? (
          <Image
            source={{ uri: thumbUri }}
            resizeMode="cover"
            style={styles.image}
          />
        ) : (
          <View style={styles.placeholder}>
            <Icon
              name={isVideo ? 'video' : 'photo'}
              size={28}
              color={colors.brand}
            />
          </View>
        )}
        {isVideo ? (
          <View style={styles.videoBadge}>
            <Icon name="video" size={13} color={colors.white} />
          </View>
        ) : null}
        <View style={[styles.state, inCloud && styles.stateUploaded]}>
          <Text style={[styles.stateText, inCloud && styles.stateTextUploaded]}>
            {stateText}
          </Text>
        </View>
        <View style={styles.index}>
          <Text style={styles.indexText}>
            {String(index + 1).padStart(2, '0')}
          </Text>
        </View>
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {item.name}
      </Text>
      <Text numberOfLines={1} style={styles.meta}>
        {isVideo ? 'Video' : 'Photo'} · {formatBytes(item.size)}
        {item.spaceLabel ? ` · ${item.spaceLabel}` : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 3, minWidth: 0, marginBottom: 12 },
  pressed: { opacity: 0.86 },
  media: {
    aspectRatio: 1,
    overflow: 'hidden',
    borderRadius: radius.md,
    backgroundColor: colors.sageSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  videoBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(16,37,31,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  index: {
    position: 'absolute',
    left: 8,
    top: 8,
    minWidth: 28,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: { ...type.dataBold, fontSize: 10, color: colors.brandDark },
  state: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateUploaded: { backgroundColor: colors.brand },
  stateText: { ...type.dataBold, fontSize: 10, color: colors.brandDark },
  stateTextUploaded: { color: colors.white },
  name: { ...type.dataBold, color: colors.textDark, marginTop: 6 },
  meta: { ...type.data, color: colors.muted, marginTop: 2, fontSize: 11 },
});
