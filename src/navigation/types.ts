import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { VaultSession } from '../domain/vaultSession';

export type RootStackParamList = {
  Vault: undefined;
  /** `ids` is the gallery's filtered and sorted order the viewer pages through. */
  MediaDetail: { id: string; ids: string[] };
  Settings: undefined;
  StorageSpaces: undefined;
};

export type ScreenProps<RouteName extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, RouteName> & {
    session: VaultSession;
    onLock: () => void;
  };
