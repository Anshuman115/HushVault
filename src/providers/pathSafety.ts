// Provider object keys must stay inside the destination folder and must never
// carry control characters, so a stored path cannot introduce a terminator or
// escape sequence into a provider request.
export function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isSafeRelativeKey(key: string, allowEmpty = false): boolean {
  if (typeof key !== 'string' || (!allowEmpty && key.length === 0))
    return false;
  if (
    key.startsWith('/') ||
    key.endsWith('/') ||
    key.includes('\\') ||
    hasControlCharacter(key)
  )
    return false;
  return key
    .split('/')
    .every(part => part.length > 0 && part !== '.' && part !== '..');
}
