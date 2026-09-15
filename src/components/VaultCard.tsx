import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { VaultItem } from '../repositories/manifestRepository';
import { colors, radius, type } from '../theme';
import { Icon } from './Icon';

type Props = {
  item: VaultItem;
  onPress: () => void;
  index: number;
  previewUri?: string;
  columns?: number;
};

export function VaultCard({
  item,
  onPress,
  index,
  previewUri,
  columns = 3,
}: Props) {
  const isVideo = item.mimeType.startsWith('video/');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isVideo ? 'Video' : 'Photo'}: ${item.name}`}
      accessibilityHint={`${formatBytes(
        item.size,
      )}. Opens the encrypted preview.`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.wrap,
        { width: `${100 / columns}%` },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.media}>
        {previewUri ? (
          <Image
            source={{ uri: previewUri }}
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
        <View style={styles.index}>
          <Text style={styles.indexText}>
            {String(index + 1).padStart(2, '0')}
          </Text>
        </View>
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {item.name}
      </Text>
      <Text style={styles.meta}>
        {isVideo ? 'Video' : 'Photo'} · {formatBytes(item.size)}
      </Text>
    </Pressable>
  );
}

function formatBytes(value: number): string {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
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
  name: { ...type.dataBold, color: colors.textDark, marginTop: 6 },
  meta: { ...type.data, color: colors.muted, marginTop: 2, fontSize: 11 },
});
