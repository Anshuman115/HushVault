import { svgSize, viewerPage } from '../src/domain/viewerPage';

const photo = {
  kind: 'photo' as const,
  mimeType: 'image/jpeg',
  thumbUri: 'file:///t.jpg',
};

describe('viewerPage', () => {
  test('photos and videos get their own page', () => {
    expect(viewerPage(photo)).toBe('photo');
    expect(viewerPage({ ...photo, kind: 'video', thumbUri: null })).toBe(
      'video',
    );
  });

  test('a photo that never got a thumbnail cannot be previewed', () => {
    expect(viewerPage({ ...photo, thumbUri: null })).toBe('cantPreview');
  });

  test('an SVG is drawn by the viewer, so it needs no thumbnail', () => {
    expect(
      viewerPage({ ...photo, mimeType: 'image/svg+xml', thumbUri: null }),
    ).toBe('photo');
  });

  test('an unknown kind cannot be previewed', () => {
    expect(viewerPage({ ...photo, kind: 'archive' as never })).toBe(
      'cantPreview',
    );
  });
});

describe('svgSize', () => {
  test('uses the viewBox first', () => {
    expect(
      svgSize('<svg width="10" height="10" viewBox="0 0 300 200"></svg>'),
    ).toEqual({ w: 300, h: 200 });
    expect(svgSize("<svg viewBox='5,5,40,20'/>")).toEqual({ w: 40, h: 20 });
  });

  test('falls back to width and height with units', () => {
    expect(svgSize('<svg width="120px" height="80px"/>')).toEqual({
      w: 120,
      h: 80,
    });
  });

  test('is null without a usable size', () => {
    expect(svgSize('<svg xmlns="x"></svg>')).toBeNull();
    expect(svgSize('<svg width="100%" height="100%"/>')).toBeNull();
    expect(svgSize('<svg viewBox="0 0 0 0"/>')).toBeNull();
    expect(svgSize('not an svg')).toBeNull();
  });
});
