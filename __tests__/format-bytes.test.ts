import { formatBytes } from '../src/domain/formatBytes';

test('sizes switch to the next unit at 1024', () => {
  expect(formatBytes(512)).toBe('1 KB');
  expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  expect(formatBytes(1023 * 1024 * 1024)).toBe('1023.0 MB');
  expect(formatBytes(12.4 * 1000 * 1000 * 1000)).toBe('11.5 GB');
});
