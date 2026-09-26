import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { VaultSession } from '../domain/vaultSession';

export type RootStackParamList = {
  Vault: undefined;
  MediaDetail: { id: string };
  Settings: undefined;
  ProviderSetup: undefined;
  RecoveryKey: undefined;
  Backup: undefined;
  Restore: undefined;
};

export type ScreenProps<RouteName extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, RouteName> & {
    session: VaultSession;
    onLock: () => void;
  };
