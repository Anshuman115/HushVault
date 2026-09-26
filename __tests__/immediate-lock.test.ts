import { createLockGeneration } from '../src/domain/lockGeneration';

test('late fingerprint completion cannot undo a newer lock', () => {
  const gate = createLockGeneration();
  const attempt = gate.beginUnlock();
  gate.lock();
  expect(gate.canAccept(attempt, true)).toBe(false);
  const retry = gate.beginUnlock();
  expect(gate.canAccept(retry, false)).toBe(false);
  expect(gate.canAccept(retry, true)).toBe(true);
});

test('background lock rejects an in-flight unlock completion', () => {
  const gate = createLockGeneration();
  const attempt = gate.beginUnlock();

  gate.lock();

  expect(gate.canAccept(attempt, true)).toBe(false);
});

test('unlock completion is accepted only in the foreground', () => {
  const gate = createLockGeneration();
  const attempt = gate.beginUnlock();

  expect(gate.canAccept(attempt, false)).toBe(false);
  expect(gate.canAccept(attempt, true)).toBe(true);
});

test('repeated locks advance the generation', () => {
  const gate = createLockGeneration();
  const firstAttempt = gate.beginUnlock();

  const firstLock = gate.lock();
  const secondLock = gate.lock();

  expect(secondLock).toBe(firstLock + 1);
  expect(gate.canAccept(firstAttempt, true)).toBe(false);
});

test('locking cancels an unlock completion', () => {
  const gate = createLockGeneration();
  const cancelledAttempt = gate.beginUnlock();

  gate.lock();

  expect(gate.canAccept(cancelledAttempt, true)).toBe(false);
});
