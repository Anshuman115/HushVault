import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { VaultSession } from '../domain/vaultSession';

export type RootStackParamList = {
  Home: undefined;
  /** `folderId` is null for All items. */
  Gallery: { folderId: string | null };
  /** `ids` is the gallery's filtered and sorted order the viewer pages through; `folderId` is its folder, null for All items. */
  MediaDetail: { id: string; ids: string[]; folderId: string | null };
  Settings: undefined;
  StorageSpaces: undefined;
};

export type ScreenProps<RouteName extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, RouteName> & {
    session: VaultSession;
    onLock: () => void;
  };
