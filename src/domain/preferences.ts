import {
  DEFAULT_GALLERY_COLUMNS,
  GalleryColumns,
  parseGalleryColumns,
} from './galleryColumns';
import { FOLDER_ARRANGEMENTS, FolderArrangement } from './folderOrder';
import { GalleryView, parseViews } from './galleryView';

export const DEFAULT_LOCK_TIMEOUT_MS = 5 * 60 * 1000;

export const LOCK_TIMEOUT_OPTIONS_MS = [
  0,
  60 * 1000,
  5 * 60 * 1000,
  15 * 60 * 1000,
];

export function lockTimeoutLabel(lockTimeoutMs: number): string {
  if (lockTimeoutMs === 0) return 'Immediately';
  if (lockTimeoutMs === 60 * 1000) return '1 minute';
  if (lockTimeoutMs === 15 * 60 * 1000) return '15 minutes';
  return '5 minutes';
}

export const THEME_MODES = ['system', 'light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

export type Preferences = {
  lockTimeoutMs: number;
  /** Leaving the app locks the vault at once; when off, only the auto-lock timeout and Lock now lock it. */
  lockWhenLeaving: boolean;
  /** The view of each gallery, by `viewKey`; a gallery without an entry uses `DEFAULT_VIEW`. */
  galleryViews: Record<string, GalleryView>;
  themeMode: ThemeMode;
  /** Tiles per row, shared by every gallery. */
  galleryColumns: GalleryColumns;
  /** How the folders are arranged on home. */
  folderArrangement: FolderArrangement;
  /** Videos play without sound; shared by every video. */
  muted: boolean;
};

export const DEFAULT_PREFERENCES: Preferences = {
  lockTimeoutMs: DEFAULT_LOCK_TIMEOUT_MS,
  lockWhenLeaving: true,
  galleryViews: {},
  themeMode: 'system',
  galleryColumns: DEFAULT_GALLERY_COLUMNS,
  folderArrangement: 'custom',
  muted: false,
};

export function parsePreferences(raw: string | null): Preferences {
  if (raw === null) return DEFAULT_PREFERENCES;
  try {
    const value = JSON.parse(raw) as Partial<
      Record<keyof Preferences, unknown>
    >;
    return {
      lockTimeoutMs: LOCK_TIMEOUT_OPTIONS_MS.includes(
        value.lockTimeoutMs as number,
      )
        ? (value.lockTimeoutMs as number)
        : DEFAULT_PREFERENCES.lockTimeoutMs,
      lockWhenLeaving: value.lockWhenLeaving !== false,
      galleryViews: parseViews(value.galleryViews),
      themeMode: THEME_MODES.includes(value.themeMode as ThemeMode)
        ? (value.themeMode as ThemeMode)
        : DEFAULT_PREFERENCES.themeMode,
      galleryColumns: parseGalleryColumns(value.galleryColumns),
      folderArrangement: FOLDER_ARRANGEMENTS.includes(
        value.folderArrangement as FolderArrangement,
      )
        ? (value.folderArrangement as FolderArrangement)
        : DEFAULT_PREFERENCES.folderArrangement,
      muted: value.muted === true,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function serializePreferences(preferences: Preferences): string {
  return JSON.stringify(preferences);
}
