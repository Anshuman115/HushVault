import { useEffect, useState } from 'react';
import { loadThumbnail } from '../platform/cloudVault';
import type { LibraryItem } from '../platform/localLibrary';

/** A Cloud only item without a thumbnail on the phone fetches it from its connected space. */
export function needsCloudThumbnail(
  item: Pick<LibraryItem, 'thumbUri' | 'state' | 'spaceConnected'>,
) {
  return !item.thumbUri && item.state === 'cloudOnly' && item.spaceConnected;
}

/**
 * The thumbnail to show for an item: the one on the phone, or, when `fetchThumb` is set, the one
 * downloaded from the cloud once the view mounts.
 */
export function useThumbnailUri(
  id: string,
  thumbUri: string | null,
  fetchThumb: boolean,
) {
  const [fetchedUri, setFetchedUri] = useState<string | null>(null);
  useEffect(() => {
    if (!fetchThumb) return;
    loadThumbnail(id).then(setFetchedUri, () => undefined);
  }, [fetchThumb, id]);
  return thumbUri ?? fetchedUri;
}
