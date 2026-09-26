import React, { useState } from 'react';
import type { NavigationProp } from '@react-navigation/native';
import { MediaDetailScreen } from '../screens/MediaDetailScreen';
import { ProviderSetupScreen } from '../screens/ProviderSetupScreen';
import { RecoveryKeyScreen } from '../screens/RecoveryKeyScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { RestoreScreen } from '../screens/RestoreScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { VaultScreen } from '../screens/VaultScreen';
import { VaultSession } from '../domain/vaultSession';
import type { RootStackParamList, ScreenProps } from '../navigation/types';

type Props = {
  session: VaultSession;
  onLock: () => void;
  timeoutMs: number;
  onTimeoutChange: (timeoutMs: number) => void;
};

type Route = keyof RootStackParamList;
type WebNavigation = NavigationProp<RootStackParamList>;

export function WebVaultApp({
  session,
  onLock,
  timeoutMs,
  onTimeoutChange,
}: Props) {
  const [route, setRoute] = useState<Route>('Vault');
  const [mediaId, setMediaId] = useState('');

  const navigation = {
    navigate(name: Route, params?: RootStackParamList[Route]) {
      if (name === 'MediaDetail' && params && 'id' in params)
        setMediaId(params.id);
      setRoute(name);
    },
    goBack() {
      setRoute(route === 'ProviderSetup' ? 'Settings' : 'Vault');
    },
  } as WebNavigation;

  if (route === 'Settings')
    return (
      <SettingsScreen
        navigation={
          navigation as unknown as ScreenProps<'Settings'>['navigation']
        }
        route={{ key: 'Settings', name: 'Settings' }}
        session={session}
        onLock={onLock}
        timeoutMs={timeoutMs}
        onTimeoutChange={onTimeoutChange}
      />
    );

  if (route === 'ProviderSetup')
    return (
      <ProviderSetupScreen
        navigation={
          navigation as unknown as ScreenProps<'ProviderSetup'>['navigation']
        }
        route={{ key: 'ProviderSetup', name: 'ProviderSetup' }}
        session={session}
        onLock={onLock}
      />
    );

  if (route === 'RecoveryKey')
    return (
      <RecoveryKeyScreen
        navigation={
          navigation as unknown as ScreenProps<'RecoveryKey'>['navigation']
        }
        route={{ key: 'RecoveryKey', name: 'RecoveryKey' }}
        session={session}
        onLock={onLock}
      />
    );

  if (route === 'Backup')
    return (
      <BackupScreen
        session={session}
        onLock={onLock}
        onBack={() => setRoute('Settings')}
      />
    );

  if (route === 'Restore')
    return (
      <RestoreScreen
        navigation={
          navigation as unknown as ScreenProps<'Restore'>['navigation']
        }
        route={{ key: 'Restore', name: 'Restore' }}
        session={session}
        onLock={onLock}
      />
    );

  if (route === 'MediaDetail')
    return (
      <MediaDetailScreen
        navigation={
          navigation as unknown as ScreenProps<'MediaDetail'>['navigation']
        }
        route={{
          key: 'MediaDetail',
          name: 'MediaDetail',
          params: { id: mediaId },
        }}
        session={session}
        onLock={onLock}
      />
    );

  return (
    <VaultScreen
      session={session}
      onLock={onLock}
      onSettings={() => setRoute('Settings')}
      onOpen={id => {
        setMediaId(id);
        setRoute('MediaDetail');
      }}
    />
  );
}
