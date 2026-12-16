import RNFS from 'react-native-fs';
import {
  DEFAULT_LOCK_TIMEOUT_MS,
  parseLockTimeoutMs,
  serializeLockTimeoutMs,
} from '../domain/lockPreferences';

const path = `${RNFS.DocumentDirectoryPath}/hushvault-preferences.json`;

export async function loadLockTimeoutMs(): Promise<number> {
  try {
    if (!(await RNFS.exists(path))) return DEFAULT_LOCK_TIMEOUT_MS;
    return parseLockTimeoutMs(await RNFS.readFile(path, 'utf8'));
  } catch {
    return DEFAULT_LOCK_TIMEOUT_MS;
  }
}

export async function saveLockTimeoutMs(lockTimeoutMs: number): Promise<void> {
  await RNFS.writeFile(path, serializeLockTimeoutMs(lockTimeoutMs), 'utf8');
}
