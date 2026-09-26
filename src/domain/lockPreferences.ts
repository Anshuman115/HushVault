export const DEFAULT_LOCK_TIMEOUT_MS = 5 * 60 * 1000;

export const ALLOWED_LOCK_TIMEOUTS_MS = [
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

export function nextLockTimeoutMs(current: number): number {
  const index = ALLOWED_LOCK_TIMEOUTS_MS.indexOf(current);
  const nextIndex =
    (index === -1 ? 0 : index + 1) % ALLOWED_LOCK_TIMEOUTS_MS.length;
  return ALLOWED_LOCK_TIMEOUTS_MS[nextIndex];
}

export function parseLockTimeoutMs(raw: string | null): number {
  if (raw === null) return DEFAULT_LOCK_TIMEOUT_MS;
  try {
    const value = JSON.parse(raw) as { lockTimeoutMs?: unknown };
    if (
      typeof value.lockTimeoutMs === 'number' &&
      ALLOWED_LOCK_TIMEOUTS_MS.includes(value.lockTimeoutMs)
    ) {
      return value.lockTimeoutMs;
    }
    return DEFAULT_LOCK_TIMEOUT_MS;
  } catch {
    return DEFAULT_LOCK_TIMEOUT_MS;
  }
}

export function serializeLockTimeoutMs(lockTimeoutMs: number): string {
  return JSON.stringify({ lockTimeoutMs });
}
