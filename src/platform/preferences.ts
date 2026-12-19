import RNFS from 'react-native-fs';
import type { GalleryView } from '../domain/galleryView';
import {
  DEFAULT_PREFERENCES,
  Preferences,
  parsePreferences,
  serializePreferences,
} from '../domain/preferences';

const path = `${RNFS.DocumentDirectoryPath}/hushvault-preferences.json`;

// The preferences as of the last load or save, so a screen can use them on its first render.
let cached: Preferences | null = null;

/** Reads the preferences from the file. The app loads them once before it shows anything. */
export async function loadPreferences(): Promise<Preferences> {
  try {
    cached = (await RNFS.exists(path))
      ? parsePreferences(await RNFS.readFile(path, 'utf8'))
      : DEFAULT_PREFERENCES;
  } catch {
    cached = DEFAULT_PREFERENCES;
  }
  return cached;
}

/** The preferences in memory: the defaults until the first load. */
export function currentPreferences(): Preferences {
  return cached ?? DEFAULT_PREFERENCES;
}

export async function savePreferences(
  changes: Partial<Preferences>,
): Promise<void> {
  const next = { ...(cached ?? (await loadPreferences())), ...changes };
  cached = next;
  await RNFS.writeFile(path, serializePreferences(next), 'utf8');
}

/** Remembers the view of one gallery, by `viewKey`, and keeps the others. */
export async function saveGalleryView(
  key: string,
  view: GalleryView,
): Promise<void> {
  await savePreferences({
    galleryViews: { ...currentPreferences().galleryViews, [key]: view },
  });
}
