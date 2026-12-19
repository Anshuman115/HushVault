import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { SpaceIcon } from '../components/SpaceIcon';
import { ListRow } from '../components/ListRow';
import { ListSection } from '../components/ListSection';
import { ScrollPage } from '../components/ScrollPage';
import { Sheet } from '../components/Sheet';
import { TextField } from '../components/TextField';
import { useToast } from '../components/Toast';
import { useStyles, useTheme } from '../components/useTheme';
import { formatFree } from '../domain/formatBytes';
import {
  gbText,
  LIMIT_ERROR,
  limitBytesFromGb,
  limitText,
} from '../domain/bucketLimit';
import { RootStackParamList } from '../navigation/types';
import {
  connectGoogleDrive,
  disconnectSpace,
  listSpaces,
  setSpaceLimit,
  StorageSpace,
} from '../platform/cloudVault';
import { Colors, size, space, typography } from '../theme';
import { errorText } from '../domain/errorText';

export function StorageSpacesScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'StorageSpaces'>) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const [spaces, setSpaces] = useState<StorageSpace[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [target, setTarget] = useState<StorageSpace | null>(null);
  const [step, setStep] = useState<'menu' | 'limit' | 'confirm' | null>(null);
  const [limitGb, setLimitGb] = useState('');
  const [limitError, setLimitError] = useState('');

  const fail = useCallback(
    (title: string, error: unknown) =>
      toast(`${title}: ${errorText(error, 'Try again.')}`),
    [toast],
  );

  const load = useCallback(async () => {
    try {
      setSpaces(await listSpaces());
    } catch (error) {
      fail('Could not load storage spaces', error);
    }
  }, [fail]);

  // The Add Cloudflare R2 and Add S3 screens open on top of this one.
  useEffect(() => {
    load();
    return navigation.addListener('focus', load);
  }, [navigation, load]);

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

  function editLimit(storageSpace: StorageSpace) {
    setLimitGb(gbText(storageSpace.limitBytes!));
    setLimitError('');
    setStep('limit');
  }

  async function changeLimit(storageSpace: StorageSpace) {
    const limitBytes = limitBytesFromGb(limitGb);
    if (limitBytes === null) {
      setLimitError(LIMIT_ERROR);
      return;
    }
    setStep(null);
    try {
      await setSpaceLimit(storageSpace.key, limitBytes);
      await load();
    } catch (error) {
      fail('Could not change the limit', error);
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
        Uploads go to the space with the most free space unless you choose one.
      </Text>
      {spaces.length ? (
        <ListSection title="Connected">
          {spaces.map(storageSpace => (
            <ListRow
              key={storageSpace.key}
              leading={<SpaceIcon type={storageSpace.type} />}
              title={storageSpace.label}
              secondary={formatFree(storageSpace.freeBytes)}
              value={
                storageSpace.limitBytes === undefined
                  ? undefined
                  : `Limit ${limitText(storageSpace.limitBytes)}`
              }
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
        <ListRow
          title="Cloudflare R2"
          leading={<Icon name="plus" size={size.icon} color={colors.accent} />}
          onPress={() => navigation.navigate('AddR2')}
        />
        <ListRow
          title="S3-compatible storage"
          leading={<Icon name="plus" size={size.icon} color={colors.accent} />}
          onPress={() => navigation.navigate('AddS3')}
        />
      </ListSection>
      {target ? (
        <>
          <Sheet visible={step === 'menu'} onClose={() => setStep(null)}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>
              {target.label}
            </Text>
            {target.limitBytes === undefined ? null : (
              <ListRow
                title="Change size limit"
                leading={
                  <Icon
                    name="settings"
                    size={size.icon}
                    color={colors.textMuted}
                  />
                }
                onPress={() => editLimit(target)}
              />
            )}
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
            visible={step === 'limit'}
            title="Size limit"
            message="Uploads stop when the files in this bucket reach the limit."
            confirmLabel="Save"
            cancelLabel="Cancel"
            onConfirm={() => changeLimit(target)}
            onClose={() => setStep(null)}
          >
            <TextField
              label="Size limit (GB)"
              value={limitGb}
              onChangeText={value => {
                setLimitGb(value);
                setLimitError('');
              }}
              keyboardType="decimal-pad"
              error={limitError}
            />
          </Dialog>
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
