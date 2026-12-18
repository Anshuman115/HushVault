import { formatBytes } from '../src/domain/formatBytes';

test('sizes are decimal and switch to the next unit at 1000', () => {
  expect(formatBytes(400)).toBe('1 KB');
  expect(formatBytes(1500)).toBe('2 KB');
  expect(formatBytes(2_000_000)).toBe('2.0 MB');
  expect(formatBytes(999_000_000)).toBe('999.0 MB');
  expect(formatBytes(12_400_000_000)).toBe('12.4 GB');
});
