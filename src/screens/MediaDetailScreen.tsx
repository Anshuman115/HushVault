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
import { LegacyButton as Button } from '../components/LegacyButton';
import { Icon } from '../components/Icon';
import { Rule, Screen } from '../components/Screen';
import { deleteFromBoth, removeFromCloud } from '../platform/cloudVault';
import {
  LibraryItem,
  listLibrary,
  removeFromPhone,
} from '../platform/localLibrary';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { formatBytes } from '../domain/formatBytes';
import { markActivity } from '../domain/activity';
import { requireRemoved } from '../domain/removalResult';
import { colors, radius, spacing, type } from '../theme';

export function MediaDetailScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'MediaDetail'>) {
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [videoError, setVideoError] = useState(false);
  const [busy, setBusy] = useState(false);
  const reveal = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (item?.kind === 'photo') {
      Animated.timing(reveal, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }).start();
    }
  }, [item, reveal]);

  useEffect(() => {
    let active = true;
    listLibrary().then(
      library =>
        active &&
        setItem(
          library.items.find(value => value.id === route.params.id) ?? null,
        ),
    );
    return () => {
      active = false;
    };
  }, [route.params.id]);

  if (!item)
    return (
      <Screen
        scroll
        title="Opening item"
        subtitle="Reading the item from this device."
      />
    );

  const selected = item;
  const isVideo = selected.kind === 'video';

  const place = selected.spaceLabel ?? 'the cloud';

  function confirm(
    title: string,
    message: string,
    action: string,
    run: () => Promise<void>,
  ) {
    Alert.alert(title, message, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: action,
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await run();
          } catch (error) {
            Alert.alert(
              'Not finished',
              error instanceof Error ? error.message : 'Try again.',
            );
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  const removePhoneCopy = () =>
    confirm(
      'Remove from phone?',
      `The file leaves this phone. The item stays in ${place} and shows as Cloud only. Tap it to download again.`,
      'Remove',
      async () => {
        requireRemoved(
          await removeFromPhone([selected.id]),
          'The item is no longer uploaded.',
        );
        navigation.goBack();
      },
    );

  const removeCloudCopy = () =>
    confirm(
      'Remove from cloud?',
      `The encrypted copy is deleted from ${place}. The item stays on this phone.`,
      'Remove',
      async () => {
        requireRemoved(
          await removeFromCloud([selected.id]),
          `Connect ${selected.spaceLabel} to delete its cloud copy`,
        );
        setItem({ ...selected, state: 'onPhone', spaceLabel: null });
      },
    );

  function deleteEverywhere() {
    if (selected.state !== 'onPhone' && !selected.spaceConnected) {
      Alert.alert(
        'Not finished',
        `Connect ${selected.spaceLabel} to delete its cloud copy`,
      );
      return;
    }
    confirm(
      'Delete from both?',
      `The item is deleted from this phone${
        selected.state === 'uploaded' ? ` and from ${place}` : ''
      }. This cannot be undone. Flash storage deletion cannot be guaranteed.`,
      'Delete',
      async () => {
        requireRemoved(
          await deleteFromBoth([selected.id]),
          `Connect ${selected.spaceLabel} to delete its cloud copy`,
        );
        navigation.goBack();
      },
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
      subtitle={isVideo ? 'Video' : 'Photo'}
    >
      <View style={styles.frame}>
        {!isVideo ? (
          <Animated.Image
            accessibilityLabel="Private preview"
            resizeMode="contain"
            source={{ uri: selected.fileUri }}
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
        ) : !videoError ? (
          <Video
            source={{ uri: selected.fileUri }}
            style={styles.preview}
            controls
            resizeMode="contain"
            onProgress={markActivity}
            onError={() => setVideoError(true)}
          />
        ) : (
          <View style={styles.placeholder}>
            <Icon name="video" size={44} color={colors.sage} />
            <Text style={styles.placeholderText}>
              This video could not be played on this device.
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
          <Text style={styles.metaKey}>Item ID</Text>
          <Text numberOfLines={1} style={styles.metaValue}>
            {selected.id}
          </Text>
        </View>
      </View>

      <Rule dark />
      <View style={styles.actions}>
        {selected.state === 'uploaded' ? (
          <>
            <Button
              label="Remove from phone"
              onPress={removePhoneCopy}
              variant="secondary"
              tone="dark"
              disabled={busy}
            />
            <Button
              label="Remove from cloud"
              onPress={removeCloudCopy}
              variant="secondary"
              tone="dark"
              disabled={busy}
            />
          </>
        ) : null}
        <Button
          label="Delete from both"
          onPress={deleteEverywhere}
          variant="danger"
          tone="dark"
          disabled={busy}
          icon={<Icon name="trash" size={18} color="#f2b8b0" />}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
