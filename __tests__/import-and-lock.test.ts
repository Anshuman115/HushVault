import { validateImport } from '../src/domain/importValidation';
import { LockManager } from '../src/domain/LockManager';

describe('import validation', () => {
  it('accepts an image and normalises its media kind', () => {
    expect(
      validateImport({
        uri: 'content://media/1',
        name: 'portrait.JPG',
        type: 'image/jpeg',
        size: 1024,
      }),
    ).toEqual({ ok: true, kind: 'image' });
  });

  it('accepts browser object URLs for local media imports', () => {
    expect(
      validateImport({
        uri: 'blob:https://hushvault.local/clip',
        name: 'clip.mp4',
        type: 'video/mp4',
        size: 1024,
      }),
    ).toEqual({ ok: true, kind: 'video' });
  });

  it('rejects unsupported files, unsafe paths, and oversized media', () => {
    expect(
      validateImport({
        uri: 'https://example.com/a.jpg',
        name: 'a.jpg',
        type: 'image/jpeg',
        size: 10,
      }),
    ).toEqual({
      ok: false,
      reason: 'Choose a file from this device',
    });
    expect(
      validateImport({
        uri: 'content://media/1',
        name: 'a.pdf',
        type: 'application/pdf',
        size: 10,
      }),
    ).toEqual({
      ok: false,
      reason: 'HushVault supports photos and videos only',
    });
    expect(
      validateImport({
        uri: 'content://media/1',
        name: 'a.mp4',
        type: 'video/mp4',
        size: 600 * 1024 * 1024,
      }),
    ).toEqual({ ok: false, reason: 'That file is larger than 512 MB' });
  });
});

describe('LockManager', () => {
  it('locks manually and after the configured idle timeout', () => {
    let now = 1000;
    const lock = new LockManager(60_000, () => now);
    lock.unlock();
    expect(lock.isLocked()).toBe(false);
    now += 60_001;
    expect(lock.isLocked()).toBe(true);
    lock.unlock();
    lock.lock();
    expect(lock.isLocked()).toBe(true);
  });
});
