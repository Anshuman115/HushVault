let openDialogs = 0;

/** Runs a call that opens a system dialog; the app may background meanwhile without locking. */
export async function withSystemDialog<T>(run: () => Promise<T>): Promise<T> {
  openDialogs += 1;
  try {
    return await run();
  } finally {
    openDialogs -= 1;
  }
}

export function systemDialogIsOpen(): boolean {
  return openDialogs > 0;
}
