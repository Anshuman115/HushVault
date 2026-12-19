/** The message of a thrown error, or `fallback` when something other than an Error was thrown. */
export function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
