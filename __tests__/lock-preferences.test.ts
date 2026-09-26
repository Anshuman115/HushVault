import {
  DEFAULT_LOCK_TIMEOUT_MS,
  nextLockTimeoutMs,
  parseLockTimeoutMs,
  serializeLockTimeoutMs,
  lockTimeoutLabel,
} from '../src/domain/lockPreferences';

describe('lock preferences', () => {
  it('defaults to five minutes when nothing is stored', () => {
    expect(parseLockTimeoutMs(null)).toBe(DEFAULT_LOCK_TIMEOUT_MS);
  });

  it('round trips an allowed value', () => {
    const serialized = serializeLockTimeoutMs(0);
    expect(parseLockTimeoutMs(serialized)).toBe(0);
  });

  it('falls back to the default for corrupted or out-of-range data', () => {
    expect(parseLockTimeoutMs('not json')).toBe(DEFAULT_LOCK_TIMEOUT_MS);
    expect(parseLockTimeoutMs(JSON.stringify({ lockTimeoutMs: 999 }))).toBe(
      DEFAULT_LOCK_TIMEOUT_MS,
    );
    expect(parseLockTimeoutMs(JSON.stringify({ lockTimeoutMs: 'soon' }))).toBe(
      DEFAULT_LOCK_TIMEOUT_MS,
    );
  });

  it('cycles through allowed timeouts in order', () => {
    expect(nextLockTimeoutMs(0)).toBe(60 * 1000);
    expect(nextLockTimeoutMs(60 * 1000)).toBe(5 * 60 * 1000);
    expect(nextLockTimeoutMs(5 * 60 * 1000)).toBe(15 * 60 * 1000);
    expect(nextLockTimeoutMs(15 * 60 * 1000)).toBe(0);
  });

  it('labels every allowed timeout', () => {
    expect(lockTimeoutLabel(0)).toBe('Immediately');
    expect(lockTimeoutLabel(60 * 1000)).toBe('1 minute');
    expect(lockTimeoutLabel(5 * 60 * 1000)).toBe('5 minutes');
    expect(lockTimeoutLabel(15 * 60 * 1000)).toBe('15 minutes');
  });
});
