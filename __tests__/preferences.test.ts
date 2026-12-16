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
      gallerySort: 'date-desc',
      themeMode: 'system',
    });
  });

  it('round trips allowed values', () => {
    const preferences = {
      lockTimeoutMs: 0,
      gallerySort: 'name-asc',
      themeMode: 'dark',
    } as const;
    expect(parsePreferences(serializePreferences(preferences))).toEqual(
      preferences,
    );
  });

  it('falls back to the defaults for corrupted or out-of-range data', () => {
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES);
    expect(
      parsePreferences(
        JSON.stringify({ lockTimeoutMs: 999, gallerySort: 'sideways' }),
      ),
    ).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences(JSON.stringify({ lockTimeoutMs: 'soon' }))).toEqual(
      DEFAULT_PREFERENCES,
    );
  });

  it('keeps a valid value when the others are invalid', () => {
    expect(
      parsePreferences(
        JSON.stringify({ lockTimeoutMs: 0, gallerySort: 1, themeMode: 'neon' }),
      ),
    ).toEqual({ ...DEFAULT_PREFERENCES, lockTimeoutMs: 0 });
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
});
