import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { version } from '../../package.json';
import { ListRow } from '../components/ListRow';
import { ListSection } from '../components/ListSection';
import { OptionSheet } from '../components/OptionSheet';
import { ScrollPage } from '../components/ScrollPage';
import { useToast } from '../components/Toast';
import { useTheme } from '../components/useTheme';
import {
  biometricsAreSupported,
  biometricUnlockIsEnabled,
  disableBiometricUnlock,
  enableBiometricUnlock,
} from '../domain/vaultSession';
import {
  LOCK_TIMEOUT_OPTIONS_MS,
  THEME_MODE_LABELS,
  THEME_MODES,
  lockTimeoutLabel,
} from '../domain/preferences';
import { storageSummary, usageLabel } from '../domain/storageSummary';
import { ScreenProps } from '../navigation/types';
import { listSpaces } from '../platform/cloudVault';
import { useLibraryItems, useLibraryLoaded } from '../platform/libraryStore';
import { errorText } from '../domain/errorText';

const lockTimeoutOptions = LOCK_TIMEOUT_OPTIONS_MS.map(value => ({
  value,
  label: lockTimeoutLabel(value),
}));
const themeOptions = THEME_MODES.map(value => ({
  value,
  label: THEME_MODE_LABELS[value],
}));

export function SettingsScreen({
  navigation,
  onLock,
  session,
  timeoutMs,
  onTimeoutChange,
  lockWhenLeaving,
  onLockWhenLeavingChange,
}: ScreenProps<'Settings'> & {
  timeoutMs: number;
  onTimeoutChange: (timeoutMs: number) => void;
  lockWhenLeaving: boolean;
  onLockWhenLeavingChange: (lockWhenLeaving: boolean) => void;
}) {
  const { mode, setMode } = useTheme();
  const toast = useToast();
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometric, setBiometric] = useState(false);
  const [connected, setConnected] = useState<number | null>(null);
  const loaded = useLibraryLoaded();
  const items = useLibraryItems();
  const summary = useMemo(() => storageSummary(items), [items]);
  const [picker, setPicker] = useState<'timeout' | 'theme' | null>(null);

  const loadConnected = useCallback(() => {
    listSpaces()
      .then(spaces => setConnected(spaces.length))
      .catch(() => setConnected(null));
  }, []);

  useEffect(() => {
    biometricUnlockIsEnabled()
      .then(setBiometric)
      .catch(() => setBiometric(false));
  }, []);

  // A fingerprint can be enrolled in the phone settings while this screen stays open.
  useEffect(() => {
    const check = () =>
      biometricsAreSupported()
        .then(setBiometricAvailable)
        .catch(() => setBiometricAvailable(false));
    check();
    const unsubscribe = navigation.addListener('focus', check);
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') check();
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, [navigation]);

  // Storage spaces can change on the screen this one opens.
  useEffect(() => {
    loadConnected();
    return navigation.addListener('focus', loadConnected);
  }, [navigation, loadConnected]);

  async function toggleBiometric(value: boolean) {
    if (!session) return;
    try {
      if (value) {
        if (!(await enableBiometricUnlock(session.vaultKey))) return;
      } else await disableBiometricUnlock();
      setBiometric(value);
    } catch (error) {
      toast(errorText(error, 'Set up a screen lock on this device first.'));
    }
  }

  return (
    <ScrollPage title="Settings" onBack={() => navigation.goBack()}>
      <ListSection title="Security">
        <ListRow
          title="Fingerprint unlock"
          secondary={
            biometricAvailable
              ? undefined
              : 'Set up a fingerprint in phone settings'
          }
          toggle={{
            value: biometric,
            onChange: toggleBiometric,
            disabled: !biometricAvailable,
          }}
        />
        <ListRow
          title="Change password"
          chevron
          onPress={() => navigation.navigate('ChangePassword')}
        />
        <ListRow
          title="Auto-lock"
          value={lockTimeoutLabel(timeoutMs)}
          onPress={() => setPicker('timeout')}
        />
        <ListRow
          title="Lock when leaving the app"
          secondary="When off, the vault stays open while you use other apps until auto-lock."
          toggle={{
            value: lockWhenLeaving,
            onChange: onLockWhenLeavingChange,
            disabled: timeoutMs === 0,
          }}
        />
        <ListRow title="Lock now" onPress={onLock} />
      </ListSection>
      <ListSection title="Storage">
        <ListRow
          title="Storage spaces"
          value={
            connected === null
              ? undefined
              : connected === 0
              ? 'None connected'
              : `${connected} connected`
          }
          chevron
          onPress={() => navigation.navigate('StorageSpaces')}
        />
        {loaded && (
          <>
            <ListRow title="On this phone" value={usageLabel(summary.phone)} />
            {summary.spaces.map(space => (
              <ListRow
                key={space.label}
                title={space.label}
                value={usageLabel(space)}
              />
            ))}
          </>
        )}
      </ListSection>
      <ListSection title="Appearance">
        <ListRow
          title="Theme"
          value={THEME_MODE_LABELS[mode]}
          onPress={() => setPicker('theme')}
        />
      </ListSection>
      <ListSection title="About">
        <ListRow
          title="Privacy"
          secondary="Cloud copies are encrypted on this phone first"
        />
        <ListRow title="Version" value={version} />
      </ListSection>
      <OptionSheet
        visible={picker === 'timeout'}
        title="Auto-lock"
        options={lockTimeoutOptions}
        value={timeoutMs}
        onSelect={onTimeoutChange}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === 'theme'}
        title="Theme"
        options={themeOptions}
        value={mode}
        onSelect={setMode}
        onClose={() => setPicker(null)}
      />
    </ScrollPage>
  );
}
