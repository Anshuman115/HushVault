const fileName = 'HushVault-Recovery-Key.txt';

export async function saveRecoveryKeyToFile(key: string): Promise<void> {
  const url = URL.createObjectURL(
    new Blob([`${key}\n`], { type: 'text/plain;charset=utf-8' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
