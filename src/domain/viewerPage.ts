import type { LibraryItem } from '../platform/localLibrary';

export const SVG_MIME = 'image/svg+xml';

export type ViewerPage = 'photo' | 'video' | 'document' | 'cantPreview';

/**
 * The page the viewer opens for an item that is on the phone. A photo without a thumbnail failed to
 * decode at import (damaged or not an image), so it goes straight to the "can't preview" page; the
 * viewer draws an SVG itself, so it needs none. A PDF without a thumbnail is protected or damaged. A kind the viewer does not know is not previewed either.
 */
export function viewerPage(
  item: Pick<LibraryItem, 'kind' | 'mimeType' | 'thumbUri'>,
): ViewerPage {
  if (item.kind === 'video') return 'video';
  if (item.kind === 'document' && item.thumbUri) return 'document';
  if (item.kind === 'photo' && (item.thumbUri || item.mimeType === SVG_MIME))
    return 'photo';
  return 'cantPreview';
}

/** The width and height of an SVG document: its viewBox, else its width and height; null without either. */
export function svgSize(xml: string): { w: number; h: number } | null {
  const root = /<svg\b[^>]*>/i.exec(xml)?.[0] ?? '';
  const attribute = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(root)?.[1];
  const box = attribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  // A percentage is relative to a parent the vault does not have.
  const length = (name: string) => {
    const value = attribute(name);
    return value?.includes('%') ? NaN : parseFloat(value ?? '');
  };
  const w = box?.length === 4 ? box[2] : length('width');
  const h = box?.length === 4 ? box[3] : length('height');
  return w > 0 && h > 0 ? { w, h } : null;
}

/**
 * The SVG text without any reference that points outside the document. react-native-svg loads the
 * `href` of an `<image>` or `<feImage>` from wherever it points (a server, a file), and a vault must
 * not contact anything when a file is opened. Only `#id` and `data:` references stay.
 */
export function withoutExternalReferences(xml: string): string {
  return xml.replace(
    /\s(?:xlink:)?href\s*=\s*(?:"\s*([^"]*)"|'\s*([^']*)')/g,
    (attribute, double?: string, single?: string) =>
      /^(#|data:)/.test(double ?? single ?? '') ? attribute : '',
  );
}
