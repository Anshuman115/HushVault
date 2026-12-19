/** The toast after an import, such as "2 added, 1 skipped". */
export function importSummary({
  added,
  skipped,
  failed,
  cancelled,
}: {
  added: unknown[];
  skipped: number;
  failed: number;
  cancelled: number;
}) {
  return [
    `${added.length} added`,
    skipped && `${skipped} skipped`,
    failed && `${failed} could not be read`,
    cancelled && `${cancelled} cancelled`,
  ]
    .filter(Boolean)
    .join(', ');
}

export function originalsText(count: number) {
  return `${count} original${count === 1 ? '' : 's'}`;
}

/** The toast after Android deleted the originals. */
export function deleteSummary({
  deleted,
  notDeleted,
}: {
  deleted: number;
  notDeleted: number;
}) {
  return `${originalsText(deleted)} deleted${
    notDeleted ? `, ${notDeleted} not deleted` : ''
  }`;
}
