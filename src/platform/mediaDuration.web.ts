function isSupportedUri(uri: string): boolean {
  return uri.startsWith('blob:') || uri.startsWith('file://');
}

export function getMediaDurationMs(uri: string): Promise<number | null> {
  if (!isSupportedUri(uri) || typeof document === 'undefined')
    return Promise.resolve(null);

  return new Promise(resolve => {
    const video = document.createElement('video');
    let settled = false;
    const finish = (durationMs: number | null) => {
      if (settled) return;
      settled = true;
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      resolve(durationMs);
    };

    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const durationSeconds = video.duration;
      const durationMs = durationSeconds * 1000;
      finish(
        Number.isFinite(durationMs) &&
          Number.isSafeInteger(Math.round(durationMs)) &&
          durationMs >= 0
          ? Math.round(durationMs)
          : null,
      );
    };
    video.onerror = () => finish(null);
    try {
      video.src = uri;
      video.load();
    } catch {
      finish(null);
    }
  });
}
