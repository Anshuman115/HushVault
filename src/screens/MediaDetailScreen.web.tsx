import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Note } from '../components/Note';
import { Rule, Screen } from '../components/Screen';
import { bytesToDataUri } from '../platform/privateFileSystem';
import { ScreenProps } from '../navigation/types';
import { VaultItem } from '../repositories/manifestRepository';
import { colors, radius, spacing, type } from '../theme';

export function MediaDetailScreen({
  route,
  navigation,
  session,
}: ScreenProps<'MediaDetail'>) {
  const [item, setItem] = useState<VaultItem | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    session.repository
      .listItems()
      .then(items => {
        const found = items.find(value => value.id === route.params.id) || null;
        if (!active || !found) return;
        setItem(found);
        if (found.mimeType.startsWith('image/')) {
          session.repository
            .readBytes(found.id)
            .then(
              bytes =>
                active && setPreview(bytesToDataUri(bytes, found.mimeType)),
            )
            .catch(() => undefined);
        } else if (found.mimeType.startsWith('video/')) {
          session.repository
            .readBytes(found.id)
            .then(bytes => {
              if (!active) return;
              const arrayBuffer = bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength,
              ) as ArrayBuffer;
              const blob = new Blob([arrayBuffer], { type: found.mimeType });
              objectUrl = URL.createObjectURL(blob);
              setVideoUrl(objectUrl);
            })
            .catch(() => active && setVideoError(true));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [route.params.id, session]);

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
          <Image
            accessibilityLabel="Decrypted private preview"
            resizeMode="contain"
            source={{ uri: preview }}
            style={styles.preview}
          />
        ) : videoUrl && !videoError ? (
          React.createElement('video', {
            src: videoUrl,
            controls: true,
            style: {
              width: '100%',
              height: 320,
              borderRadius: radius.sm,
              backgroundColor: colors.black,
            },
            onError: () => setVideoError(true),
          })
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
                  ? 'This video could not be played in this browser.'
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
          Playing this video holds a temporary unencrypted copy in browser
          memory. It is released when you leave this screen.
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
