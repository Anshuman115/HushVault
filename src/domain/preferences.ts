import { GALLERY_SORTS, GallerySort } from './galleryOrder';

export const DEFAULT_LOCK_TIMEOUT_MS = 5 * 60 * 1000;

const ALLOWED_LOCK_TIMEOUTS_MS = [0, 60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];

export function lockTimeoutLabel(lockTimeoutMs: number): string {
  if (lockTimeoutMs === 0) return 'Immediately';
  if (lockTimeoutMs === 60 * 1000) return '1 minute';
  if (lockTimeoutMs === 15 * 60 * 1000) return '15 minutes';
  return '5 minutes';
}

export function nextLockTimeoutMs(current: number): number {
  const index = ALLOWED_LOCK_TIMEOUTS_MS.indexOf(current);
  const nextIndex =
    (index === -1 ? 0 : index + 1) % ALLOWED_LOCK_TIMEOUTS_MS.length;
  return ALLOWED_LOCK_TIMEOUTS_MS[nextIndex];
}

export type Preferences = {
  lockTimeoutMs: number;
  gallerySort: GallerySort;
};

export const DEFAULT_PREFERENCES: Preferences = {
  lockTimeoutMs: DEFAULT_LOCK_TIMEOUT_MS,
  gallerySort: 'date-desc',
};

export function parsePreferences(raw: string | null): Preferences {
  if (raw === null) return DEFAULT_PREFERENCES;
  try {
    const value = JSON.parse(raw) as Partial<
      Record<keyof Preferences, unknown>
    >;
    return {
      lockTimeoutMs: ALLOWED_LOCK_TIMEOUTS_MS.includes(
        value.lockTimeoutMs as number,
      )
        ? (value.lockTimeoutMs as number)
        : DEFAULT_PREFERENCES.lockTimeoutMs,
      gallerySort: GALLERY_SORTS.includes(value.gallerySort as GallerySort)
        ? (value.gallerySort as GallerySort)
        : DEFAULT_PREFERENCES.gallerySort,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function serializePreferences(preferences: Preferences): string {
  return JSON.stringify(preferences);
}
