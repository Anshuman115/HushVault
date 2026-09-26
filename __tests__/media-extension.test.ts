import { extensionForMimeType } from '../src/domain/mediaExtension';

describe('extensionForMimeType', () => {
  it('maps known image and video mime types', () => {
    expect(extensionForMimeType('image/jpeg')).toBe('jpg');
    expect(extensionForMimeType('video/mp4')).toBe('mp4');
    expect(extensionForMimeType('video/quicktime')).toBe('mov');
  });

  it('falls back to a safe generic extension for unknown types', () => {
    expect(extensionForMimeType('application/octet-stream')).toBe('bin');
  });
});
