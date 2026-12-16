const MB = 1024 * 1024;
const GB = 1024 * MB;

export function formatBytes(value: number): string {
  if (value < MB) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return value < GB
    ? `${(value / MB).toFixed(1)} MB`
    : `${(value / GB).toFixed(1)} GB`;
}
