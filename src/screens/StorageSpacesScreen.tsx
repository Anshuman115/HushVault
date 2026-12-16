import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { ListRow } from '../components/ListRow';
import { ListSection } from '../components/ListSection';
import { ScrollPage } from '../components/ScrollPage';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { useStyles, useTheme } from '../components/useTheme';
import { formatBytes } from '../domain/formatBytes';
import { RootStackParamList } from '../navigation/types';
import {
  connectGoogleDrive,
  disconnectSpace,
  listSpaces,
  StorageSpace,
} from '../platform/cloudVault';
import { Colors, size, space, typography } from '../theme';

function freeText(storageSpace: StorageSpace) {
  if (storageSpace.freeBytes === null) return 'Free space unknown';
  return storageSpace.freeBytes >= 2 ** 60
    ? 'Unlimited free space'
    : `${formatBytes(storageSpace.freeBytes)} free`;
}

export function StorageSpacesScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'StorageSpaces'>) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const [spaces, setSpaces] = useState<StorageSpace[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [target, setTarget] = useState<StorageSpace | null>(null);
  const [step, setStep] = useState<'menu' | 'confirm' | null>(null);

  const fail = useCallback(
    (title: string, error: unknown) =>
      toast(
        `${title}: ${error instanceof Error ? error.message : 'Try again.'}`,
      ),
    [toast],
  );

  const load = useCallback(async () => {
    try {
      setSpaces(await listSpaces());
    } catch (error) {
      fail('Could not load storage spaces', error);
    }
  }, [fail]);

  useEffect(() => {
    load();
  }, [load]);

  async function connect() {
    setConnecting(true);
    try {
      // A cancelled sign-in resolves null and changes nothing.
      if (await connectGoogleDrive()) await load();
    } catch (error) {
      fail('Could not connect', error);
    } finally {
      setConnecting(false);
    }
  }

  async function disconnect(storageSpace: StorageSpace) {
    setStep(null);
    try {
      await disconnectSpace(storageSpace.key);
      await load();
    } catch (error) {
      fail('Could not disconnect', error);
    }
  }

  return (
    <ScrollPage title="Storage spaces" onBack={() => navigation.goBack()}>
      <Text style={styles.intro}>
        Each upload goes to the space with the most free space.
      </Text>
      {spaces.length ? (
        <ListSection title="Connected">
          {spaces.map(storageSpace => (
            <ListRow
              key={storageSpace.key}
              leading={
                <Icon name="drive" size={size.icon} color={colors.textMuted} />
              }
              title={storageSpace.label}
              secondary={freeText(storageSpace)}
              onPress={() => {
                setTarget(storageSpace);
                setStep('menu');
              }}
            />
          ))}
        </ListSection>
      ) : null}
      <ListSection title="Add">
        <ListRow
          title="Google Drive"
          leading={
            connecting ? (
              <ActivityIndicator color={colors.accent} style={styles.spinner} />
            ) : (
              <Icon name="plus" size={size.icon} color={colors.accent} />
            )
          }
          onPress={connecting ? undefined : connect}
        />
      </ListSection>
      {target ? (
        <>
          <Sheet visible={step === 'menu'} onClose={() => setStep(null)}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>
              {target.label}
            </Text>
            <ListRow
              title="Disconnect"
              destructive
              leading={
                <Icon name="trash" size={size.icon} color={colors.danger} />
              }
              onPress={() => setStep('confirm')}
            />
          </Sheet>
          <Dialog
            visible={step === 'confirm'}
            title={`Disconnect ${target.label}?`}
            message="Items on this account stay in your gallery. Connect it again to reach them."
            confirmLabel="Disconnect"
            cancelLabel="Cancel"
            destructive
            onConfirm={() => disconnect(target)}
            onClose={() => setStep(null)}
          />
        </>
      ) : null}
    </ScrollPage>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    intro: {
      ...typography.bodySmall,
      color: c.textMuted,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
    },
    // Matches the 24dp icon it replaces so the row does not shift.
    spinner: { width: size.icon, height: size.icon },
    sheetTitle: {
      ...typography.title,
      color: c.text,
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
    },
  });
