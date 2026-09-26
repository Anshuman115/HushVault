import { getMediaDurationMs } from '../src/platform/mediaDuration.web';

describe('web media duration bridge', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete (globalThis as { document?: Document }).document;
  });

  test('reads duration metadata from a local file URI in milliseconds', async () => {
    const video = {
      preload: '',
      src: '',
      duration: 12.345,
      onloadedmetadata: undefined,
      onerror: undefined,
      load: jest.fn(),
      removeAttribute: jest.fn(),
    } as unknown as HTMLVideoElement;
    const createElement = jest.fn(() => video);
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement },
    });

    const result = getMediaDurationMs('file:///private/clip.mp4');
    video.onloadedmetadata?.(new Event('loadedmetadata'));

    await expect(result).resolves.toBe(12_345);
    expect(createElement).toHaveBeenCalledWith('video');
    expect(video.load).toHaveBeenCalledTimes(1);
  });

  test('returns null without reading remote or unsupported URIs', async () => {
    const createElement = jest.fn();
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement },
    });

    await expect(
      getMediaDurationMs('https://example.com/clip.mp4'),
    ).resolves.toBeNull();
    expect(createElement).not.toHaveBeenCalled();
  });
});
