// Decimal units, as Android's own storage screens count.
const KB = 1000;
const MB = 1000 * KB;
export const GB = 1000 * MB;

/** What a storage space has left: unknown when the account could not be reached, unlimited at 2^60 bytes or more. */
export function formatFree(freeBytes: number | null): string {
  if (freeBytes === null) return 'Free space unknown';
  if (freeBytes === 0) return 'Full';
  return freeBytes >= 2 ** 60
    ? 'Unlimited free space'
    : `${formatBytes(freeBytes)} free`;
}

export function formatBytes(value: number): string {
  if (value < MB) return `${Math.max(1, Math.round(value / KB))} KB`;
  return value < GB
    ? `${(value / MB).toFixed(1)} MB`
    : `${(value / GB).toFixed(1)} GB`;
}
