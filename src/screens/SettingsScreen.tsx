import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { SettingRow } from '../components/SettingRow';
import { SurfaceCard } from '../components/SurfaceCard';
import { ArchiveLabel, Screen } from '../components/Screen';
import {
  biometricUnlockIsAvailable,
  disableBiometricUnlock,
  enableBiometricUnlock,
} from '../domain/vaultSession';
import { ScreenProps } from '../navigation/types';
import { colors, spacing, type } from '../theme';
import { lockTimeoutLabel, nextLockTimeoutMs } from '../domain/preferences';

export function SettingsScreen({
  navigation,
  onLock,
  session,
  timeoutMs,
  onTimeoutChange,
}: ScreenProps<'Settings'> & {
  timeoutMs: number;
  onTimeoutChange: (timeoutMs: number) => void;
}) {
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometric, setBiometric] = useState(false);

  useEffect(() => {
    biometricUnlockIsAvailable()
      .then(setBiometricAvailable)
      .catch(() => setBiometricAvailable(false));
  }, []);

  async function toggleBiometric(value: boolean) {
    try {
      if (value) await enableBiometricUnlock(session.vaultKey);
      else await disableBiometricUnlock();
      setBiometric(value);
    } catch (error) {
      Alert.alert(
        'Biometrics unavailable',
        error instanceof Error
          ? error.message
          : 'Set up a screen lock on this device first.',
      );
    }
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
      title="Settings"
      subtitle="Customize your privacy experience."
    >
      <ArchiveLabel>Security</ArchiveLabel>
      <SurfaceCard padded={false}>
        <View style={styles.row}>
          <View style={styles.copy}>
            <Text style={styles.rowTitle}>Enable Biometric Unlock</Text>
            <Text style={styles.rowDetail}>
              {biometricAvailable
                ? 'Use your device authentication for quicker access.'
                : 'Set up a device lock to enable biometrics.'}
            </Text>
          </View>
          <Switch
            value={biometric}
            onValueChange={toggleBiometric}
            disabled={!biometricAvailable}
            trackColor={{ false: colors.borderStrong, true: colors.sage }}
            thumbColor={biometric ? colors.brand : colors.muted}
          />
        </View>
        <SettingRow
          title="Auto-lock timeout"
          detail="Lock after a quiet period."
          value={lockTimeoutLabel(timeoutMs)}
          onPress={() => onTimeoutChange(nextLockTimeoutMs(timeoutMs))}
          hideDivider
        />
      </SurfaceCard>

      <ArchiveLabel>Storage</ArchiveLabel>
      <SurfaceCard padded={false}>
        <SettingRow
          title="Storage spaces"
          detail="Connect cloud accounts to upload your items"
          onPress={() => navigation.navigate('StorageSpaces')}
          hideDivider
        />
      </SurfaceCard>

      <ArchiveLabel>Recovery</ArchiveLabel>
      <SurfaceCard padded={false}>
        <SettingRow
          title="Recovery key"
          detail="Create a one-time offline unlock key"
          onPress={() => navigation.navigate('RecoveryKey')}
          control={<Icon name="key" size={19} color={colors.brand} />}
          hideDivider
        />
      </SurfaceCard>

      <ArchiveLabel>Appearance</ArchiveLabel>
      <SurfaceCard padded={false}>
        <SettingRow
          title="Theme"
          detail="HushVault light and forest dark states"
          value="System"
          hideDivider
        />
      </SurfaceCard>

      <ArchiveLabel>About</ArchiveLabel>
      <SurfaceCard padded={false}>
        <SettingRow
          title="Privacy by default"
          detail="Media stays in app-private storage behind your app lock."
        />
        <SettingRow
          title="HushVault"
          detail="Private today. Yours tomorrow."
          hideDivider
        />
      </SurfaceCard>

      <View style={styles.lockAction}>
        <Button
          label="Lock Vault"
          variant="ghost"
          onPress={onLock}
          icon={<Icon name="lock" size={18} color={colors.muted} />}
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
  row: {
    minHeight: 74,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  copy: { flex: 1 },
  rowTitle: { ...type.bodyBold, color: colors.textDark },
  rowDetail: { ...type.data, color: colors.muted, marginTop: 3 },
  lockAction: { marginTop: spacing.lg },
});
