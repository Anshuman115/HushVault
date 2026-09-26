import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Video from 'react-native-video';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Note } from '../components/Note';
import { Rule, Screen } from '../components/Screen';
import {
  bytesToDataUri,
  deleteTempPlaintext,
  writeTempPlaintext,
} from '../platform/privateFileSystem';
import { extensionForMimeType } from '../domain/mediaExtension';
import { ScreenProps } from '../navigation/types';
import { VaultItem } from '../repositories/manifestRepository';
import { colors, radius, spacing, type } from '../theme';
import { createPlaybackLease } from '../platform/playbackLease';

export function MediaDetailScreen({
  route,
  navigation,
  session,
}: ScreenProps<'MediaDetail'>) {
  const [item, setItem] = useState<VaultItem | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [videoError, setVideoError] = useState(false);
  const reveal = useRef(new Animated.Value(0)).current;
  const playbackLease = useRef(createPlaybackLease()).current;

  useEffect(() => {
    if (preview) {
      Animated.timing(reveal, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }).start();
    }
  }, [preview, reveal]);

  useEffect(() => {
    let active = true;
    let tempUri: string | null = null;
    const token = playbackLease.capture();
    session.repository
      .listItems()
      .then(items => {
        const found = items.find(value => value.id === route.params.id) || null;
        if (!active || !found || !playbackLease.isCurrent(token)) return;
        setItem(found);
        if (found.mimeType.startsWith('image/')) {
          session.repository
            .readBytes(found.id)
            .then(
              bytes =>
                active &&
                playbackLease.isCurrent(token) &&
                setPreview(bytesToDataUri(bytes, found.mimeType)),
            )
            .catch(() => undefined);
        } else if (found.mimeType.startsWith('video/')) {
          session.repository
            .readBytes(found.id)
            .then(bytes =>
              writeTempPlaintext(bytes, extensionForMimeType(found.mimeType)),
            )
            .then(uri => {
              if (!active || !playbackLease.isCurrent(token)) {
                deleteTempPlaintext(uri).catch(() => undefined);
                return;
              }
              tempUri = uri;
              setVideoUri(uri);
            })
            .catch(() => active && setVideoError(true));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      playbackLease.invalidate();
      if (tempUri) deleteTempPlaintext(tempUri).catch(() => undefined);
    };
  }, [playbackLease, route.params.id, session]);

  if (!item)
    return (
      <Screen
        scroll
        title="Opening item"
        subtitle="Reading the encrypted copy on this device."
      />
    );

  const selected = item;
  const isVideo = selected.mimeType.startsWith('video/');

  function remove() {
    Alert.alert(
      'Remove from vault?',
      'This removes the local encrypted copy. Flash storage deletion cannot be guaranteed.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await session.repository.deleteItem(selected.id);
            navigation.goBack();
          },
        },
      ],
    );
  }

  return (
    <Screen
      dark
      scroll
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => navigation.goBack()}
          style={styles.back}
        >
          <Icon name="back" size={20} color={colors.ivory} />
        </Pressable>
      }
      title={selected.name}
      subtitle={
        isVideo
          ? 'Video · decrypted for viewing'
          : 'Photo · decrypted for viewing'
      }
    >
      <View style={styles.frame}>
        {preview ? (
          <Animated.Image
            accessibilityLabel="Decrypted private preview"
            resizeMode="contain"
            source={{ uri: preview }}
            style={[
              styles.preview,
              {
                opacity: reveal,
                transform: [
                  {
                    scale: reveal.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.97, 1],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : videoUri && !videoError ? (
          <Video
            source={{ uri: videoUri }}
            style={styles.preview}
            controls
            resizeMode="contain"
            onError={() => setVideoError(true)}
          />
        ) : (
          <View style={styles.placeholder}>
            <Icon
              name={isVideo ? 'video' : 'photo'}
              size={44}
              color={colors.folderDeep}
            />
            <Text style={styles.placeholderText}>
              {isVideo
                ? videoError
                  ? 'This video could not be played on this device.'
                  : 'Decrypting video for playback.'
                : 'Preview could not be opened.'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.metaSheet}>
        <Text style={styles.metaLabel}>STORED PRIVATELY</Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaKey}>Type</Text>
          <Text style={styles.metaValue}>{selected.mimeType}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaKey}>Size</Text>
          <Text style={styles.metaValue}>{formatBytes(selected.size)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaKey}>Object ID</Text>
          <Text numberOfLines={1} style={styles.metaValue}>
            {selected.id}
          </Text>
        </View>
      </View>

      {isVideo ? (
        <Note
          tone="warning"
          title="TEMPORARY PLAINTEXT"
          icon={<Icon name="video" size={18} color={colors.warning} />}
        >
          Playing this video writes a temporary unencrypted copy to the app
          cache. It is deleted when you leave this screen.
        </Note>
      ) : null}

      <Rule dark />
      <Button
        label="Remove local copy"
        onPress={remove}
        variant="danger"
        tone="dark"
        icon={<Icon name="trash" size={18} color="#f2b8b0" />}
      />
    </Screen>
  );
}

function formatBytes(value: number): string {
  return value < 1024 * 1024
    ? `${Math.max(1, Math.round(value / 1024))} KB`
    : `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

const styles = StyleSheet.create({
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeChip: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.forestSoft,
  },
  codeChipText: { ...type.label, color: colors.muted, fontSize: 9 },
  frame: {
    marginTop: spacing.lg,
    backgroundColor: colors.forestDeep,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 10,
  },
  preview: {
    width: '100%',
    height: 320,
    backgroundColor: colors.black,
    borderRadius: radius.sm,
  },
  placeholder: {
    minHeight: 260,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  placeholderText: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
  },
  metaSheet: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.forestSoft,
    padding: spacing.md,
  },
  metaLabel: {
    ...type.label,
    color: colors.sage,
    fontSize: 9,
    marginBottom: spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: colors.sage,
  },
  metaKey: { ...type.data, color: colors.sage },
  metaValue: {
    ...type.dataBold,
    color: colors.ivory,
    flexShrink: 1,
    textAlign: 'right',
  },
});
