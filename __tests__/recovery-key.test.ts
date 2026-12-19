import { formatRecoveryKey, parseRecoveryKey } from '../src/crypto/recovery';
import {
  createRecovery,
  createVault,
  unlockRecovery,
} from '../src/crypto/vault';
import { bytesToBase64 } from '../src/crypto/encoding';

jest.mock('../src/platform/vaultKdf', () => require('./support/fakeVaultKdf'));

test('recovery uses a distinct key and rejects a wrong secret', async () => {
  const key = new Uint8Array(32).fill(7);
  const recovery = await createRecovery(key);
  expect(await unlockRecovery(recovery.secret, recovery.envelope)).toEqual(key);
  await expect(
    unlockRecovery(new Uint8Array(32), recovery.envelope),
  ).rejects.toThrow();
  expect(JSON.stringify(recovery.envelope)).not.toContain('secret');
});

test('recovery key is grouped and checksum protected', () => {
  const secret = new Uint8Array(32).fill(9);
  const formatted = formatRecoveryKey(secret);
  expect(formatted).toContain('-');
  expect(parseRecoveryKey(formatted)).toEqual(secret);
  expect(() => parseRecoveryKey(`${formatted.slice(0, -1)}x`)).toThrow();
});

test('recovery key parsing preserves URL-safe payload dashes', () => {
  const secret = Uint8Array.from({ length: 32 }, (_, index) => index + 127);
  const formatted = formatRecoveryKey(secret);

  expect(
    bytesToBase64(secret).replaceAll('+', '-').replaceAll('/', '_'),
  ).toContain('-');
  expect(parseRecoveryKey(formatted)).toEqual(secret);
});

test('a new vault config carries the recovery wrapping that the formatted key opens', async () => {
  const setup = await createVault('a long enough password');
  const stored = JSON.parse(JSON.stringify(setup.config));

  const secret = parseRecoveryKey(formatRecoveryKey(setup.recoverySecret));

  expect(await unlockRecovery(secret, stored.recovery)).toEqual(setup.vaultKey);
});
