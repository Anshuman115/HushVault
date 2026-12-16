import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { ArchiveLabel, Screen } from '../components/Screen';
import { SurfaceCard } from '../components/SurfaceCard';
import { formatBytes } from '../domain/formatBytes';
import { RootStackParamList } from '../navigation/types';
import {
  connectGoogleDrive,
  disconnectSpace,
  listSpaces,
  StorageSpace,
} from '../platform/cloudVault';
import { colors, spacing, type } from '../theme';

function freeText(space: StorageSpace) {
  if (space.freeBytes === null) return 'Free space unavailable';
  return space.freeBytes >= 2 ** 60
    ? 'Unlimited free space'
    : `${formatBytes(space.freeBytes)} free`;
}

function showError(title: string, error: unknown) {
  Alert.alert(title, error instanceof Error ? error.message : 'Try again.');
}

export function StorageSpacesScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'StorageSpaces'>) {
  const [spaces, setSpaces] = useState<StorageSpace[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setSpaces(await listSpaces());
    } catch (error) {
      showError('Could not load storage spaces', error);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function connect() {
    setBusy(true);
    try {
      // A cancelled sign-in resolves null and changes nothing.
      if (await connectGoogleDrive()) await load();
    } catch (error) {
      showError('Could not connect', error);
    } finally {
      setBusy(false);
    }
  }

  function confirmDisconnect(space: StorageSpace) {
    Alert.alert(
      `Disconnect ${space.label}?`,
      'Items on this account stay in your gallery. Connect it again to reach them.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: async () => {
            try {
              await disconnectSpace(space.key);
              await load();
            } catch (error) {
              showError('Could not disconnect', error);
            }
          },
        },
      ],
    );
  }

  return (
    <Screen
      scroll
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => navigation.goBack()}
          style={styles.back}
        >
          <Icon name="back" size={18} color={colors.textDark} />
        </Pressable>
      }
      title="Storage spaces"
      subtitle="Each item is uploaded to one account, so free space adds up."
    >
      <ArchiveLabel>Connected accounts</ArchiveLabel>
      <SurfaceCard padded={false}>
        {spaces && !spaces.length ? (
          <Text style={styles.empty}>No storage space connected yet.</Text>
        ) : null}
        {spaces?.map(space => (
          <View key={space.key} style={styles.row}>
            <View style={styles.copy}>
              <Text numberOfLines={1} style={styles.rowTitle}>
                {space.label}
              </Text>
              <Text style={styles.rowDetail}>{freeText(space)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Disconnect ${space.label}`}
              onPress={() => confirmDisconnect(space)}
              style={styles.disconnect}
            >
              <Text style={styles.disconnectText}>Disconnect</Text>
            </Pressable>
          </View>
        ))}
      </SurfaceCard>
      <View style={styles.connect}>
        <Button
          label="Connect Google Drive"
          onPress={connect}
          loading={busy}
          icon={<Icon name="plus" size={18} color={colors.white} />}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: {
    width: 48,
    height: 48,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  empty: { ...type.data, color: colors.muted, padding: spacing.md },
  row: {
    minHeight: 74,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  copy: { flex: 1, minWidth: 0 },
  rowTitle: { ...type.bodyBold, color: colors.textDark },
  rowDetail: { ...type.data, color: colors.muted, marginTop: 3 },
  disconnect: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disconnectText: { ...type.dataBold, color: colors.danger },
  connect: { marginTop: spacing.lg },
});
