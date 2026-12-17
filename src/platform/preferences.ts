import RNFS from 'react-native-fs';
import type { GalleryView } from '../domain/galleryView';
import {
  DEFAULT_PREFERENCES,
  Preferences,
  parsePreferences,
  serializePreferences,
} from '../domain/preferences';

const path = `${RNFS.DocumentDirectoryPath}/hushvault-preferences.json`;

export async function loadPreferences(): Promise<Preferences> {
  try {
    if (!(await RNFS.exists(path))) return DEFAULT_PREFERENCES;
    return parsePreferences(await RNFS.readFile(path, 'utf8'));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(
  changes: Partial<Preferences>,
): Promise<void> {
  const next = { ...(await loadPreferences()), ...changes };
  await RNFS.writeFile(path, serializePreferences(next), 'utf8');
}

/** Remembers the view of one gallery, by folder id or `ALL_ITEMS_KEY`, and keeps the others. */
export async function saveGalleryView(
  key: string,
  view: GalleryView,
): Promise<void> {
  const { galleryViews } = await loadPreferences();
  await savePreferences({ galleryViews: { ...galleryViews, [key]: view } });
}
