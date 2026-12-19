import { columnsAfterPinch } from '../src/domain/galleryColumns';
import {
  DEFAULT_PREFERENCES,
  parsePreferences,
  serializePreferences,
  lockTimeoutLabel,
} from '../src/domain/preferences';

describe('preferences', () => {
  it('defaults to five minutes and newest first when nothing is stored', () => {
    expect(parsePreferences(null)).toEqual({
      lockTimeoutMs: 5 * 60 * 1000,
      lockWhenLeaving: true,
      galleryViews: {},
      themeMode: 'system',
      galleryColumns: 3,
      folderArrangement: 'custom',
      muted: false,
    });
  });

  it('round trips allowed values', () => {
    const preferences = {
      lockTimeoutMs: 0,
      lockWhenLeaving: false,
      galleryViews: {
        all: { type: 'video', state: 'cloudOnly', sort: 'name-asc' },
      },
      themeMode: 'dark',
      galleryColumns: 5,
      folderArrangement: 'newest',
      muted: true,
    } as const;
    expect(parsePreferences(serializePreferences(preferences))).toEqual(
      preferences,
    );
  });

  it('falls back to the defaults for corrupted or out-of-range data', () => {
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES);
    expect(
      parsePreferences(
        JSON.stringify({
          lockTimeoutMs: 999,
          galleryViews: { all: { type: 'sideways' } },
        }),
      ),
    ).toEqual({
      ...DEFAULT_PREFERENCES,
      galleryViews: {
        all: { type: 'all', state: 'any', sort: 'date-desc' },
      },
    });
    expect(
      parsePreferences(
        JSON.stringify({ lockTimeoutMs: 999, galleryViews: 'none' }),
      ),
    ).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences(JSON.stringify({ lockTimeoutMs: 'soon' }))).toEqual(
      DEFAULT_PREFERENCES,
    );
  });

  it('keeps a valid value when the others are invalid', () => {
    expect(
      parsePreferences(
        JSON.stringify({
          lockTimeoutMs: 0,
          galleryViews: 1,
          themeMode: 'neon',
          galleryColumns: 6,
          folderArrangement: 'sideways',
        }),
      ),
    ).toEqual({ ...DEFAULT_PREFERENCES, lockTimeoutMs: 0 });
    expect(parsePreferences(JSON.stringify({ galleryColumns: 4 }))).toEqual({
      ...DEFAULT_PREFERENCES,
      galleryColumns: 4,
    });
    expect(parsePreferences(JSON.stringify({ themeMode: 'light' }))).toEqual({
      ...DEFAULT_PREFERENCES,
      themeMode: 'light',
    });
  });

  it('labels every allowed timeout', () => {
    expect(lockTimeoutLabel(0)).toBe('Immediately');
    expect(lockTimeoutLabel(60 * 1000)).toBe('1 minute');
    expect(lockTimeoutLabel(5 * 60 * 1000)).toBe('5 minutes');
    expect(lockTimeoutLabel(15 * 60 * 1000)).toBe('15 minutes');
  });

  it('steps one column per pinch within 3 to 5', () => {
    expect(columnsAfterPinch(4, 1.3)).toBe(3);
    expect(columnsAfterPinch(3, 1.3)).toBe(3);
    expect(columnsAfterPinch(3, 0.7)).toBe(4);
    expect(columnsAfterPinch(4, 0.7)).toBe(5);
    expect(columnsAfterPinch(5, 0.7)).toBe(5);
    expect(columnsAfterPinch(4, 1.1)).toBe(4);
    expect(columnsAfterPinch(4, 0.9)).toBe(4);
  });
});
