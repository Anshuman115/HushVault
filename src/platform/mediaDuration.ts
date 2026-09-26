import { NativeModules } from 'react-native';

type NativeMediaDuration = {
  getDurationMs(uri: string): Promise<number | null>;
};

function isLocalUri(uri: string): boolean {
  return uri.startsWith('content://') || uri.startsWith('file://');
}

export async function getMediaDurationMs(uri: string): Promise<number | null> {
  if (!isLocalUri(uri)) return null;
  const native = NativeModules.MediaDuration as NativeMediaDuration | undefined;
  if (!native?.getDurationMs) return null;
  try {
    const durationMs = await native.getDurationMs(uri);
    return typeof durationMs === 'number' &&
      Number.isSafeInteger(durationMs) &&
      durationMs >= 0
      ? durationMs
      : null;
  } catch {
    return null;
  }
}
