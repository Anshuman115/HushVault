import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { GalleryScope } from '../domain/galleryView';
import { VaultSession } from '../domain/vaultSession';

export type RootStackParamList = {
  Home: undefined;
  Gallery: { scope: GalleryScope };
  /** `ids` is the gallery's filtered and sorted order the viewer pages through; `folderId` is its folder, null for All items and Favourites. */
  MediaDetail: { id: string; ids: string[]; folderId: string | null };
  Search: undefined;
  Settings: undefined;
  StorageSpaces: undefined;
  AddR2: undefined;
  AddS3: undefined;
  ChangePassword: undefined;
};

export type ScreenProps<RouteName extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, RouteName> & {
    /** Null while the vault is locked, when only the lock screen can be used. */
    session: VaultSession | null;
    onLock: () => void;
  };
