import {
  parseLockTimeoutMs,
  serializeLockTimeoutMs,
} from '../domain/lockPreferences';

const storageKey = 'veilbox.lock-preferences';

export async function loadLockTimeoutMs(): Promise<number> {
  return parseLockTimeoutMs(localStorage.getItem(storageKey));
}

export async function saveLockTimeoutMs(lockTimeoutMs: number): Promise<void> {
  localStorage.setItem(storageKey, serializeLockTimeoutMs(lockTimeoutMs));
}
