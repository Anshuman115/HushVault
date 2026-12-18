import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';
import { ProgressBar } from './ProgressBar';
import { useLocked } from './useLocked';
import { useToast } from './Toast';
import {
  cancelDownload,
  downloadItem,
  DownloadStatus,
  downloadStatus,
} from '../platform/cloudVault';
import { rotationStyle, turnsSideways } from '../domain/rotation';
import type { LibraryItem } from '../platform/localLibrary';
import { media, space, typography } from '../theme';
import { errorText } from '../domain/errorText';

type Props = {
  item: LibraryItem;
  /** The page being shown; a download stops when it is not. */
  active: boolean;
  width: number;
  height: number;
  onDownloaded: () => void;
};

/** The thumbnail of a Cloud only item with Download and its progress. */
export function CloudOnlyPage({
  item,
  active,
  width,
  height,
  onDownloaded,
}: Props) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const locked = useLocked();
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef<{ cancelled: boolean } | null>(null);

  const stop = useCallback(() => {
    if (!run.current) return;
    run.current.cancelled = true;
    cancelDownload();
  }, []);

  // Leaving the page or the screen, or locking the vault, ends the native download.
  useEffect(() => stop, [active, locked, stop]);

  // The download runs in the native module, so progress is read from it.
  useEffect(() => {
    if (!downloading) return undefined;
    let live = true;
    const timer = setInterval(async () => {
      const next = await downloadStatus();
      if (live) setProgress(next);
    }, 1000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [downloading]);

  async function download() {
    if (!item.spaceConnected) {
      toast(`Connect ${item.spaceLabel} to download`);
      return;
    }
    const current = { cancelled: false };
    run.current = current;
    setError(null);
    setProgress(null);
    setDownloading(true);
    try {
      await downloadItem(item.id);
      if (!current.cancelled) onDownloaded();
    } catch (failure) {
      if (!current.cancelled)
        setError(errorText(failure, 'The download did not finish.'));
    } finally {
      run.current = null;
      setDownloading(false);
    }
  }

  const known = progress !== null && progress.totalBytes > 0;
  const percent = known
    ? Math.floor((progress.receivedBytes * 100) / progress.totalBytes)
    : 0;

  return (
    <View style={{ width, height }}>
      {item.thumbUri ? (
        <View style={styles.thumbnail}>
          <Image
            accessibilityLabel={`Thumbnail: ${item.name}`}
            source={{ uri: item.thumbUri }}
            resizeMode="contain"
            style={[
              turnsSideways(item.rotation)
                ? { width: height, height: width }
                : { width, height },
              rotationStyle(item.rotation),
            ]}
          />
        </View>
      ) : null}
      <View style={[styles.panel, { paddingBottom: insets.bottom + space.xl }]}>
        {error ? <Text style={styles.text}>{error}</Text> : null}
        {downloading ? (
          <View style={styles.progress}>
            <Text style={styles.text}>
              {known ? `Downloading, ${percent}%` : 'Downloading'}
            </Text>
            <ProgressBar
              value={
                known ? progress.receivedBytes / progress.totalBytes : undefined
              }
            />
          </View>
        ) : (
          <Button variant="tonal" label="Download" onPress={download} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbnail: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl,
  },
  progress: { alignSelf: 'stretch', gap: space.sm },
  text: { ...typography.bodySmall, color: media.foreground },
});
