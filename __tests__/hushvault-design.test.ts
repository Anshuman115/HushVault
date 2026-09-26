import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { colors, fonts, radius } from '../src/theme';

test('exposes the HushVault visual language and supplied logo asset', () => {
  expect(colors.forest).toBe('#10251f');
  expect(colors.ivory).toBe('#f6f3ed');
  expect(colors.sage).toBe('#b7ccb9');
  expect(colors.brand).toBe('#426f5b');
  expect(fonts.sans).toBe('sans-serif');
  expect(radius.card).toBe(18);
  expect(existsSync(resolve(__dirname, '../assets/hushvault-logo.png'))).toBe(
    true,
  );
});
