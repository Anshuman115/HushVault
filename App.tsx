import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  DarkTheme,
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { LockedScreen } from './src/screens/LockedScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { MediaDetailScreen } from './src/screens/MediaDetailScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ProviderSetupScreen } from './src/screens/ProviderSetupScreen';
import { RecoveryKeyScreen } from './src/screens/RecoveryKeyScreen';
import { BackupScreen } from './src/screens/BackupScreen';
import { RestoreScreen } from './src/screens/RestoreScreen';
import { BrandMark } from './src/components/BrandMark';
import { colors } from './src/theme';
import {
  biometricUnlockIsAvailable,
  createVaultSession,
  unlockVaultSession,
  unlockVaultSessionWithRecovery,
  unlockWithBiometrics,
  VaultSession,
} from './src/domain/vaultSession';
import { loadVaultConfig } from './src/platform/secureConfig';
import {
  loadLockTimeoutMs,
  saveLockTimeoutMs,
} from './src/platform/lockPreferences';
import { DEFAULT_LOCK_TIMEOUT_MS } from './src/domain/lockPreferences';
import type { RootStackParamList } from './src/navigation/types';
import { WebVaultApp } from './src/platform/WebVaultApp';
import { createLockGeneration } from './src/domain/lockGeneration';

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.ground,
    card: colors.ground,
    text: colors.text,
    primary: colors.brand,
    border: colors.border,
  },
};

function App() {
  const [ready, setReady] = useState(false);
  const [hasVault, setHasVault] = useState(false);
  const [session, setSession] = useState<VaultSession | null>(null);
  const [locked, setLocked] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [lockTimeoutMs, setLockTimeoutMsState] = useState(
    DEFAULT_LOCK_TIMEOUT_MS,
  );
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const unlockedAt = useRef(0);
  const lockGate = useRef(createLockGeneration()).current;
  const foreground = useRef(true);

  useEffect(() => {
    Promise.all([
      loadVaultConfig()
        .then(config => {
          const exists = Boolean(config);
          setHasVault(exists);
          setLocked(exists);
        })
        .catch(() => setHasVault(false)),
      loadLockTimeoutMs()
        .then(setLockTimeoutMsState)
        .catch(() => undefined),
      biometricUnlockIsAvailable()
        .then(setBiometricAvailable)
        .catch(() => setBiometricAvailable(false)),
    ]).finally(() => setReady(true));
  }, []);

  function setLockTimeoutMs(next: number) {
    setLockTimeoutMsState(next);
    saveLockTimeoutMs(next).catch(() => undefined);
  }

  useEffect(() => {
    if (!session) return undefined;
    unlockedAt.current = Date.now();
    const timer = setInterval(() => {
      if (
        lockTimeoutMs === 0 ||
        Date.now() - unlockedAt.current >= lockTimeoutMs
      ) {
        setLocked(true);
        setSession(null);
      }
    }, 5000);
    const state = AppState.addEventListener('change', next => {
      if (next !== 'active') {
        foreground.current = false;
        lockGate.lock();
        setLocked(true);
        setSession(null);
      } else foreground.current = true;
    });
    return () => {
      clearInterval(timer);
      state.remove();
    };
  }, [session, lockTimeoutMs, lockGate]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !session) return undefined;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (navigationRef.isReady() && navigationRef.canGoBack()) {
          navigationRef.goBack();
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [navigationRef, session]);

  async function create(password: string) {
    const next = await createVaultSession(password);
    setHasVault(true);
    setLocked(false);
    setSession(next);
  }
  async function unlock(password: string) {
    const attempt = lockGate.beginUnlock();
    const next = await unlockVaultSession(password);
    if (!lockGate.canAccept(attempt, foreground.current))
      throw new Error('Unlock was interrupted. Try again.');
    setLocked(false);
    setSession(next);
  }
  async function biometric() {
    const attempt = lockGate.beginUnlock();
    if (!(await biometricUnlockIsAvailable()))
      throw new Error('No enrolled biometrics are available');
    const next = await unlockWithBiometrics();
    if (!lockGate.canAccept(attempt, foreground.current))
      throw new Error('Unlock was interrupted. Try again.');
    setLocked(false);
    setSession(next);
  }

  async function recovery(recoveryKey: string, newPassword: string) {
    const attempt = lockGate.beginUnlock();
    const next = await unlockVaultSessionWithRecovery(recoveryKey, newPassword);
    if (!lockGate.canAccept(attempt, foreground.current))
      throw new Error('Unlock was interrupted. Try again.');
    setLocked(false);
    setSession(next);
  }

  function lock() {
    lockGate.lock();
    setLocked(true);
    setSession(null);
  }

  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle={locked ? 'light-content' : 'dark-content'}
        backgroundColor={locked ? colors.forest : colors.ivory}
      />
      {!ready ? (
        <Loading />
      ) : !session && locked ? (
        <LockedScreen
          onUnlock={unlock}
          onBiometric={biometric}
          onRecovery={recovery}
          biometricAvailable={biometricAvailable}
        />
      ) : !session ? (
        <WelcomeScreen
          hasVault={hasVault}
          onCreate={create}
          onUnlock={unlock}
          onBiometric={biometric}
        />
      ) : Platform.OS === 'web' ? (
        <WebVaultApp
          session={session}
          onLock={lock}
          timeoutMs={lockTimeoutMs}
          onTimeoutChange={setLockTimeoutMs}
        />
      ) : (
        <NavigationContainer ref={navigationRef} theme={navigationTheme}>
          <Stack.Navigator
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.ground },
            }}
          >
            <Stack.Screen name="Vault">
              {props => (
                <VaultScreen
                  {...props}
                  session={session}
                  onLock={lock}
                  onSettings={() => props.navigation.navigate('Settings')}
                  onOpen={id =>
                    props.navigation.navigate('MediaDetail', { id })
                  }
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="MediaDetail">
              {props => (
                <MediaDetailScreen {...props} session={session} onLock={lock} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Settings">
              {props => (
                <SettingsScreen
                  {...props}
                  session={session}
                  onLock={lock}
                  timeoutMs={lockTimeoutMs}
                  onTimeoutChange={setLockTimeoutMs}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ProviderSetup">
              {props => (
                <ProviderSetupScreen
                  {...props}
                  session={session}
                  onLock={lock}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="RecoveryKey">
              {props => (
                <RecoveryKeyScreen {...props} session={session} onLock={lock} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Backup">
              {props => (
                <BackupScreen
                  session={session}
                  onLock={lock}
                  onBack={() => props.navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Restore">
              {props => (
                <RestoreScreen {...props} session={session} onLock={lock} />
              )}
            </Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      )}
    </SafeAreaProvider>
  );
}

function Loading() {
  return (
    <View style={styles.loading}>
      <BrandMark size="standard" />
      <Text style={styles.text}>Opening HushVault</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.ground,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  text: {
    color: colors.muted,
    marginTop: 18,
    fontFamily: 'sans-serif',
    fontSize: 13,
    letterSpacing: 1,
  },
});
export default App;
