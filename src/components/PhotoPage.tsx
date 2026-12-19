import React, { useCallback, useEffect, useState } from 'react';
import RNFS from 'react-native-fs';
import { SVG_MIME, withoutExternalReferences } from '../domain/viewerPage';
import type { LibraryItem } from '../platform/localLibrary';
import { ZoomableImage } from './ZoomableImage';

type Props = {
  item: LibraryItem;
  width: number;
  height: number;
  onTap: () => void;
  onZoomChange: (zoomed: boolean) => void;
  /** The file cannot be shown; the viewer swaps this page for the "can't preview" page. */
  onFail: (id: string) => void;
};

/** A photo, or an SVG read from its file, in the zoomable container. */
export function PhotoPage({
  item,
  width,
  height,
  onTap,
  onZoomChange,
  onFail,
}: Props) {
  const [svg, setSvg] = useState<string>();
  const isSvg = item.mimeType === SVG_MIME;
  const fail = useCallback(() => onFail(item.id), [onFail, item.id]);

  useEffect(() => {
    if (isSvg)
      RNFS.readFile(item.fileUri, 'utf8').then(
        xml => setSvg(withoutExternalReferences(xml)),
        fail,
      );
  }, [isSvg, item.fileUri, fail]);

  if (isSvg && svg === undefined) return null;
  return (
    <ZoomableImage
      uri={item.fileUri}
      svg={svg}
      label={`Photo: ${item.name}`}
      rotation={item.rotation}
      width={width}
      height={height}
      onTap={onTap}
      onZoomChange={onZoomChange}
      onError={fail}
    />
  );
}
