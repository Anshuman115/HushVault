import { formatBytes } from './formatBytes';
import type { LibraryItem } from '../platform/localLibrary';

export type StorageSummary = {
  phone: { bytes: number; count: number };
  spaces: { label: string; bytes: number; count: number }[];
};

export function storageSummary(items: LibraryItem[]): StorageSummary {
  const summary: StorageSummary = {
    phone: { bytes: 0, count: 0 },
    spaces: [],
  };
  const spaces = new Map<string, { bytes: number; count: number }>();

  for (const item of items) {
    if (item.state === 'onPhone' || item.state === 'uploaded') {
      summary.phone.bytes += item.size;
      summary.phone.count += 1;
    }
    if (
      item.spaceLabel !== null &&
      (item.state === 'uploaded' || item.state === 'cloudOnly')
    ) {
      const space = spaces.get(item.spaceLabel) ?? { bytes: 0, count: 0 };
      space.bytes += item.size;
      space.count += 1;
      spaces.set(item.spaceLabel, space);
    }
  }

  summary.spaces = [...spaces]
    .map(([label, values]) => ({ label, ...values }))
    .sort((left, right) => left.label.localeCompare(right.label));
  return summary;
}
export function usageLabel({
  bytes,
  count,
}: {
  bytes: number;
  count: number;
}): string {
  return `${formatBytes(bytes)} · ${count} ${count === 1 ? 'item' : 'items'}`;
}
