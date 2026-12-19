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
  Keyboard,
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
import { AddBucketScreen } from './src/screens/AddBucketScreen';
import { ChangePasswordScreen } from './src/screens/ChangePasswordScreen';
import { BrandMark } from './src/components/BrandMark';
import { SharedImport } from './src/components/SharedImport';
import { ThemeProvider } from './src/components/ThemeProvider';
import { LockedContext } from './src/components/useLocked';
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
import { getLibrary, loadLibrary } from './src/platform/libraryStore';
import { flushCatalogPublish } from './src/platform/localLibrary';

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
  // Once the vault has been opened the screens stay mounted for the rest of the run; locking covers them.
  const [everOpened, setEverOpened] = useState(false);
  if (session && !everOpened) setEverOpened(true);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [lockTimeoutMs, setLockTimeoutMsState] = useState(
    DEFAULT_LOCK_TIMEOUT_MS,
  );
  const [lockWhenLeaving, setLockWhenLeavingState] = useState(true);
  // "Immediately" locks on leaving the app, whatever the switch says.
  const leaveLocks = lockWhenLeaving || lockTimeoutMs === 0;
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const lockGate = useRef(createLockGeneration()).current;
  const foreground = useRef(true);

  const refreshBiometricAvailable = useCallback(
    () =>
      biometricUnlockIsAvailable()
        .then(setBiometricAvailable)
        .catch(() => setBiometricAvailable(false)),
    [],
  );

  // The key leaves memory; Settings can have turned biometrics on or off meanwhile, so re-read them.
  const lock = useCallback(() => {
    Keyboard.dismiss();
    flushCatalogPublish();
    lockGate.lock();
    setLocked(true);
    setSession(null);
    setBiometricAvailable(false);
    refreshBiometricAvailable();
  }, [lockGate, refreshBiometricAvailable]);

  useEffect(() => {
    Promise.all([
      loadVaultConfig()
        .then(config => setLocked(Boolean(config)))
        .catch(() => undefined),
      loadPreferences()
        .then(preferences => {
          setLockTimeoutMsState(preferences.lockTimeoutMs);
          setLockWhenLeavingState(preferences.lockWhenLeaving);
        })
        .catch(() => undefined),
      refreshBiometricAvailable(),
    ]).finally(() => setReady(true));
  }, [refreshBiometricAvailable]);

  function setLockTimeoutMs(next: number) {
    setLockTimeoutMsState(next);
    savePreferences({ lockTimeoutMs: next }).catch(() => undefined);
  }

  function setLockWhenLeaving(next: boolean) {
    setLockWhenLeavingState(next);
    savePreferences({ lockWhenLeaving: next }).catch(() => undefined);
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
    // 0 means "Immediately": lock only on leaving the app, handled below.
    const idle = () => lockTimeoutMs > 0 && msSinceActivity() >= lockTimeoutMs;
    const timer = setInterval(() => {
      if (idle()) lock();
    }, 5000);
    // Time spent outside the app counts, and the timer may not have run meanwhile, so check on return.
    const state = AppState.addEventListener('change', next => {
      if (next === 'active' ? idle() : leaveLocks && !systemDialogIsOpen())
        lock();
    });
    return () => {
      clearInterval(timer);
      state.remove();
    };
  }, [session, lockTimeoutMs, leaveLocks, lock]);

  useEffect(() => {
    if (!session) return undefined;
    setCloudSession(session.vaultKey, session.config).catch(() => undefined);
    return () => {
      clearCloudSession().catch(() => undefined);
    };
  }, [session]);

  // The library is read at the first unlock. Native change events keep it current after that, also while the vault
  // is locked, so the screens kept behind the lock screen are not stale when it opens.
  const unlocked = session !== null;
  useEffect(() => {
    if (unlocked && !getLibrary().loaded) loadLibrary();
  }, [unlocked]);

  // Registered after the navigator's own handler, which would otherwise pop a screen hidden under the lock screen.
  useEffect(() => {
    if (Platform.OS !== 'android' || !everOpened) return undefined;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (!session) {
          BackHandler.exitApp();
          return true;
        }
        if (navigationRef.isReady() && navigationRef.canGoBack()) {
          navigationRef.goBack();
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [navigationRef, session, everOpened]);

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

  // Shared items are added to All items, so the app shows that gallery to make them visible.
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
          ) : (
            <LockedContext.Provider value={locked}>
              {session || everOpened ? (
                <View
                  style={styles.root}
                  importantForAccessibility={
                    locked ? 'no-hide-descendants' : 'auto'
                  }
                >
                  {session && offerFor === session ? (
                    <FingerprintOfferScreen
                      vaultKey={session.vaultKey}
                      onDone={() => setOfferFor(null)}
                    />
                  ) : (
                    <NavigationContainer
                      ref={navigationRef}
                      theme={navigationTheme}
                    >
                      {session ? (
                        <SharedImport onImported={showSharedItems} />
                      ) : null}
                      <Stack.Navigator screenOptions={{ headerShown: false }}>
                        <Stack.Screen name="Home">
                          {props => (
                            <HomeScreen
                              {...props}
                              onSearch={() =>
                                props.navigation.navigate('Search')
                              }
                              onSettings={() =>
                                props.navigation.navigate('Settings')
                              }
                              onOpen={scope =>
                                props.navigation.navigate('Gallery', {
                                  scope,
                                })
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
                                props.navigation.navigate('Gallery', {
                                  scope,
                                })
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
                              lockWhenLeaving={leaveLocks}
                              onLockWhenLeavingChange={setLockWhenLeaving}
                            />
                          )}
                        </Stack.Screen>
                        <Stack.Screen name="StorageSpaces">
                          {props => <StorageSpacesScreen {...props} />}
                        </Stack.Screen>
                        <Stack.Screen name="AddR2">
                          {props => <AddBucketScreen {...props} />}
                        </Stack.Screen>
                        <Stack.Screen name="AddS3">
                          {props => <AddBucketScreen {...props} />}
                        </Stack.Screen>
                        <Stack.Screen name="ChangePassword">
                          {props => (
                            <ChangePasswordScreen
                              {...props}
                              onPasswordChanged={config =>
                                setSession(
                                  current => current && { ...current, config },
                                )
                              }
                            />
                          )}
                        </Stack.Screen>
                      </Stack.Navigator>
                    </NavigationContainer>
                  )}
                </View>
              ) : !locked ? (
                <WelcomeScreen
                  onOpenExisting={() => setOpening(true)}
                  onCreate={create}
                />
              ) : null}
              {locked ? (
                <View style={StyleSheet.absoluteFill}>
                  <LockedScreen
                    onUnlock={unlock}
                    onBiometric={biometric}
                    onRecovery={recovery}
                    biometricAvailable={biometricAvailable}
                  />
                </View>
              ) : null}
            </LockedContext.Provider>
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
