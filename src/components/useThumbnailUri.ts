import { useEffect, useState } from 'react';
import {
  cachedThumbnail,
  cancelThumbnail,
  loadThumbnail,
} from '../platform/cloudVault';
import { useLocked } from './useLocked';
import type { LibraryItem } from '../platform/localLibrary';

/** A Cloud only item without a thumbnail on the phone fetches it from its connected space. */
export function needsCloudThumbnail(
  item: Pick<LibraryItem, 'thumbUri' | 'state' | 'spaceConnected'>,
) {
  return !item.thumbUri && item.state === 'cloudOnly' && item.spaceConnected;
}

/**
 * The thumbnail to show for an item: the one on the phone, or, when `fetchThumb` is set, the one
 * downloaded from the cloud once the view mounts. The download needs the unlocked vault, so a tile that is
 * still empty when the vault unlocks asks again.
 */
export function useThumbnailUri(
  id: string,
  thumbUri: string | null,
  fetchThumb: boolean,
) {
  const locked = useLocked();
  const [fetched, setFetched] = useState<{ id: string; uri: string } | null>(
    () => {
      const uri = cachedThumbnail(id);
      return uri ? { id, uri } : null;
    },
  );
  const fetchedUri = fetched?.id === id ? fetched.uri : cachedThumbnail(id);
  useEffect(() => {
    if (!fetchThumb || locked || fetchedUri) return;
    let active = true;
    loadThumbnail(id).then(
      uri => {
        if (active) setFetched({ id, uri });
      },
      () => undefined,
    );
    return () => {
      active = false;
      cancelThumbnail(id);
    };
  }, [fetchThumb, id, locked, fetchedUri]);
  return thumbUri ?? fetchedUri;
}
