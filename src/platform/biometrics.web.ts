export async function enableBiometricUnlock(
  _vaultKey: Uint8Array,
): Promise<void> {
  throw new Error('Biometrics are available in the Android app only');
}

export async function disableBiometricUnlock(): Promise<void> {
  return undefined;
}

export async function unlockWithBiometrics(): Promise<Uint8Array> {
  throw new Error('Biometrics are available in the Android app only');
}

export async function biometricUnlockIsAvailable(): Promise<boolean> {
  return false;
}
export function classifyBiometricFailure(
  code: string,
): 'password' | 'cancelled' {
  return code === 'user-cancel' ? 'cancelled' : 'password';
}
