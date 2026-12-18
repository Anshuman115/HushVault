import { formatBytes, GB } from './formatBytes';

export const R2_DEFAULT_LIMIT_GB = '10';

export const LIMIT_ERROR = 'Enter a size limit in GB, above 0.';

/** The size limit in bytes for a number of GB typed by the user, or null when it is not above zero. */
export function limitBytesFromGb(text: string): number | null {
  const bytes = Math.round(Number(text) * GB);
  return Number.isFinite(bytes) && bytes > 0 ? bytes : null;
}

/** The exact number of GB, as typed in the limit field. */
export function gbText(bytes: number) {
  return String(bytes / GB);
}

/** The limit as shown in a row, such as "1 MB" or "12.5 GB". */
export function limitText(bytes: number) {
  return formatBytes(bytes).replace('.0 ', ' ');
}
