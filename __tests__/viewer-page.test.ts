import {
  svgSize,
  viewerPage,
  withoutExternalReferences,
} from '../src/domain/viewerPage';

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

  test('a PDF gets the document page, unless it never got a thumbnail', () => {
    const pdf = { ...photo, kind: 'document' as const };
    expect(viewerPage(pdf)).toBe('document');
    expect(viewerPage({ ...pdf, thumbUri: null })).toBe('cantPreview');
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

describe('withoutExternalReferences', () => {
  test('removes href and xlink:href that point outside the document', () => {
    const xml = [
      '<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1 1">',
      '<image href="https://example.com/a.png" width="1" height="1"/>',
      "<image xlink:href='http://example.com/b.png'/>",
      '<image href="file:///data/user/0/x.jpg"/>',
      '<image href=" content://media/1"/>',
      '<use href="//example.com/s.svg#a"/>',
      '<feImage href="HTTPS://example.com/c.png"/>',
      '</svg>',
    ].join('');

    const clean = withoutExternalReferences(xml);

    expect(clean).not.toMatch(/example\.com|file:|content:/);
    expect(clean).toContain('<image width="1" height="1"/>');
  });

  test('keeps references inside the document and data URLs', () => {
    const xml =
      '<svg><use href="#a"/><use xlink:href=\'#b\'/><image href="data:image/png;base64,AAAA"/></svg>';

    expect(withoutExternalReferences(xml)).toBe(xml);
  });

  test('does not touch other attributes that contain href', () => {
    const xml = '<svg><a data-href="https://example.com"><rect/></a></svg>';

    expect(withoutExternalReferences(xml)).toBe(xml);
  });
});
