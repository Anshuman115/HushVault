import { createPlaybackLease } from '../src/platform/playbackLease';

test('late decrypted video cannot reopen after locking', () => {
  const lease = createPlaybackLease();
  const token = lease.capture();
  lease.invalidate();
  expect(lease.isCurrent(token)).toBe(false);
});

test('a new lease token remains valid until the next invalidation', () => {
  const lease = createPlaybackLease();
  const token = lease.capture();
  expect(lease.isCurrent(token)).toBe(true);
});

test('a stale playback completion cannot replace a newer capture', () => {
  const lease = createPlaybackLease();
  const staleToken = lease.capture();

  lease.invalidate();
  const currentToken = lease.capture();

  expect(lease.isCurrent(staleToken)).toBe(false);
  expect(lease.isCurrent(currentToken)).toBe(true);
});
