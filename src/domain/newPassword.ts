/** The first problem with a new password and its confirmation, and which field shows it; null when both are fine. */
export function newPasswordError(
  password: string,
  confirmation: string,
): { field: 'password' | 'confirmation'; message: string } | null {
  if (password.length < 10)
    return { field: 'password', message: 'Use at least 10 characters.' };
  if (password !== confirmation)
    return { field: 'confirmation', message: 'Passwords do not match.' };
  return null;
}
