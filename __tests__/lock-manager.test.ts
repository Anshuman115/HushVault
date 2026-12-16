import { LockManager } from '../src/domain/LockManager';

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
