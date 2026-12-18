import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  BackHandler,
  Platform,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import {
  CommonActions,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { LockedScreen } from './src/screens/LockedScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { MediaDetailScreen } from './src/screens/MediaDetailScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { OpenVaultScreen } from './src/screens/OpenVaultScreen';
import { FingerprintOfferScreen } from './src/screens/FingerprintOfferScreen';
import { RecoveryKeyScreen } from './src/screens/RecoveryKeyScreen';
import { StorageSpacesScreen } from './src/screens/StorageSpacesScreen';
import { AddR2Screen } from './src/screens/AddR2Screen';
import { ChangePasswordScreen } from './src/screens/ChangePasswordScreen';
import { BrandMark } from './src/components/BrandMark';
import { SharedImport } from './src/components/SharedImport';
import { ThemeProvider } from './src/components/ThemeProvider';
import { useStyles, useTheme } from './src/components/useTheme';
import { ToastProvider } from './src/components/Toast';
import { Colors } from './src/theme';
import {
  biometricUnlockIsAvailable,
  createVaultSession,
  saveNewVault,
  shouldOfferBiometricUnlock,
  unlockVaultSession,
  unlockVaultSessionWithRecovery,
  unlockWithBiometrics,
  VaultSession,
} from './src/domain/vaultSession';
import { loadVaultConfig } from './src/platform/secureConfig';
import { loadPreferences, savePreferences } from './src/platform/preferences';
import { DEFAULT_LOCK_TIMEOUT_MS } from './src/domain/preferences';
import type { RootStackParamList } from './src/navigation/types';
import { createLockGeneration } from './src/domain/lockGeneration';
import { markActivity, msSinceActivity } from './src/domain/activity';
import { systemDialogIsOpen } from './src/platform/systemDialog';
import { clearCloudSession, setCloudSession } from './src/platform/cloudVault';

const Stack = createNativeStackNavigator<RootStackParamList>();

function App() {
  const { colors: theme, scheme } = useTheme();
  const navigationTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: theme.background,
        card: theme.background,
        text: theme.text,
        primary: theme.accent,
        border: theme.separator,
        notification: theme.danger,
      },
    };
  }, [scheme, theme]);
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<VaultSession | null>(null);
  const [newVault, setNewVault] = useState<{
    session: VaultSession;
    recoveryKey: string;
  } | null>(null);
  // The session that is being offered fingerprint unlock before Home.
  const [offerFor, setOfferFor] = useState<VaultSession | null>(null);
  const [opening, setOpening] = useState(false);
  const [locked, setLocked] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [lockTimeoutMs, setLockTimeoutMsState] = useState(
    DEFAULT_LOCK_TIMEOUT_MS,
  );
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const lockGate = useRef(createLockGeneration()).current;
  const foreground = useRef(true);

  useEffect(() => {
    Promise.all([
      loadVaultConfig()
        .then(config => setLocked(Boolean(config)))
        .catch(() => undefined),
      loadPreferences()
        .then(preferences => setLockTimeoutMsState(preferences.lockTimeoutMs))
        .catch(() => undefined),
      refreshBiometricAvailable(),
    ]).finally(() => setReady(true));
  }, []);

  function refreshBiometricAvailable() {
    return biometricUnlockIsAvailable()
      .then(setBiometricAvailable)
      .catch(() => setBiometricAvailable(false));
  }

  // Settings can turn biometrics on or off while unlocked, so re-read when the vault locks.
  useEffect(() => {
    if (!session) return undefined;
    return () => {
      refreshBiometricAvailable();
    };
  }, [session]);

  function setLockTimeoutMs(next: number) {
    setLockTimeoutMsState(next);
    savePreferences({ lockTimeoutMs: next }).catch(() => undefined);
  }

  useEffect(() => {
    const state = AppState.addEventListener('change', next => {
      foreground.current = next === 'active';
    });
    return () => state.remove();
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    markActivity();
    const timer = setInterval(() => {
      // 0 means "Immediately": lock only on leaving the app, handled below.
      if (lockTimeoutMs > 0 && msSinceActivity() >= lockTimeoutMs) {
        setLocked(true);
        setSession(null);
      }
    }, 5000);
    const state = AppState.addEventListener('change', next => {
      if (next !== 'active' && !systemDialogIsOpen()) {
        lockGate.lock();
        setLocked(true);
        setSession(null);
      }
    });
    return () => {
      clearInterval(timer);
      state.remove();
    };
  }, [session, lockTimeoutMs, lockGate]);

  useEffect(() => {
    if (!session) return undefined;
    setCloudSession(session.vaultKey, session.config).catch(() => undefined);
    return () => {
      clearCloudSession().catch(() => undefined);
    };
  }, [session]);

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
    setNewVault(await createVaultSession(password));
  }
  // The vault is stored only once the user has seen its recovery key.
  async function finishCreate(created: VaultSession) {
    await saveNewVault(created);
    await start(created);
    setNewVault(null);
  }
  async function opened(next: VaultSession) {
    await start(next);
    setOpening(false);
  }
  // A new, opened or recovered vault offers fingerprint unlock first; a locked one just unlocks.
  async function start(next: VaultSession) {
    const offer = await shouldOfferBiometricUnlock().catch(() => false);
    setLocked(false);
    setOfferFor(offer ? next : null);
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
    const next = await unlockWithBiometrics();
    if (!next) return;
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
    await start(next);
  }

  function lock() {
    lockGate.lock();
    setLocked(true);
    setSession(null);
  }

  // The galleries read the library when they open, so showing All items is how shared items appear.
  const showSharedItems = useCallback(() => {
    if (navigationRef.isReady())
      navigationRef.dispatch(
        CommonActions.reset({
          index: 1,
          routes: [
            { name: 'Home' },
            { name: 'Gallery', params: { scope: { kind: 'all' } } },
          ],
        }),
      );
  }, [navigationRef]);

  return (
    <SafeAreaProvider>
      <ToastProvider>
        <GestureHandlerRootView
          style={styles.root}
          onStartShouldSetResponderCapture={() => {
            markActivity();
            return false;
          }}
        >
          <StatusBar
            barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'}
            backgroundColor={theme.background}
          />
          {!ready ? (
            <Loading />
          ) : newVault ? (
            <RecoveryKeyScreen
              recoveryKey={newVault.recoveryKey}
              onDone={() => finishCreate(newVault.session)}
            />
          ) : opening ? (
            <OpenVaultScreen
              onBack={() => setOpening(false)}
              onOpened={opened}
            />
          ) : !session && locked ? (
            <LockedScreen
              onUnlock={unlock}
              onBiometric={biometric}
              onRecovery={recovery}
              biometricAvailable={biometricAvailable}
            />
          ) : !session ? (
            <WelcomeScreen
              onOpenExisting={() => setOpening(true)}
              onCreate={create}
            />
          ) : offerFor === session ? (
            <FingerprintOfferScreen
              vaultKey={session.vaultKey}
              onDone={() => setOfferFor(null)}
            />
          ) : (
            <NavigationContainer ref={navigationRef} theme={navigationTheme}>
              <SharedImport onImported={showSharedItems} />
              <Stack.Navigator screenOptions={{ headerShown: false }}>
                <Stack.Screen name="Home">
                  {props => (
                    <HomeScreen
                      {...props}
                      onSearch={() => props.navigation.navigate('Search')}
                      onSettings={() => props.navigation.navigate('Settings')}
                      onOpen={scope =>
                        props.navigation.navigate('Gallery', { scope })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen name="Gallery">
                  {props => (
                    <VaultScreen
                      scope={props.route.params.scope}
                      onBack={props.navigation.goBack}
                      onOpen={(id, ids) =>
                        props.navigation.navigate('MediaDetail', {
                          id,
                          ids,
                          folderId:
                            props.route.params.scope.kind === 'folder'
                              ? props.route.params.scope.id
                              : null,
                        })
                      }
                    />
                  )}
                </Stack.Screen>
                <Stack.Screen name="MediaDetail">
                  {props => <MediaDetailScreen {...props} />}
                </Stack.Screen>
                <Stack.Screen name="Search">
                  {props => (
                    <SearchScreen
                      onBack={props.navigation.goBack}
                      onOpenFolder={scope =>
                        props.navigation.navigate('Gallery', { scope })
                      }
                      onOpenItem={(id, ids) =>
                        props.navigation.navigate('MediaDetail', {
                          id,
                          ids,
                          folderId: null,
                        })
                      }
                    />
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
                <Stack.Screen name="StorageSpaces">
                  {props => <StorageSpacesScreen {...props} />}
                </Stack.Screen>
                <Stack.Screen name="AddR2">
                  {props => <AddR2Screen {...props} />}
                </Stack.Screen>
                <Stack.Screen name="ChangePassword">
                  {props => (
                    <ChangePasswordScreen
                      {...props}
                      onPasswordChanged={config =>
                        setSession({ ...session, config })
                      }
                    />
                  )}
                </Stack.Screen>
              </Stack.Navigator>
            </NavigationContainer>
          )}
        </GestureHandlerRootView>
      </ToastProvider>
    </SafeAreaProvider>
  );
}

function Loading() {
  const styles = useStyles(makeLoadingStyles);
  return (
    <View style={styles.loading}>
      <BrandMark />
    </View>
  );
}

const makeLoadingStyles = (c: Colors) =>
  StyleSheet.create({
    loading: {
      flex: 1,
      backgroundColor: c.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

const styles = StyleSheet.create({ root: { flex: 1 } });

export default function Root() {
  return (
    <ThemeProvider>
      <App />
    </ThemeProvider>
  );
}
