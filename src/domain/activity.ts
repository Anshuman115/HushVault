let lastActivityAt = 0;

/** Records user activity so the auto-lock measures a quiet period, not time since unlock. */
export function markActivity() {
  lastActivityAt = Date.now();
}

export function msSinceActivity() {
  return Date.now() - lastActivityAt;
}
