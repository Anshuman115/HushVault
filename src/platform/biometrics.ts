import * as Keychain from 'react-native-keychain';
import { base64ToBytes, bytesToBase64 } from '../crypto/encoding';

const BIOMETRIC_SERVICE = 'com.hushvault.biometric-key';

export function classifyBiometricFailure(
  code: string,
): 'password' | 'cancelled' {
  return code === 'user-cancel' ? 'cancelled' : 'password';
}

export async function enableBiometricUnlock(
  vaultKey: Uint8Array,
): Promise<void> {
  await Keychain.setGenericPassword('vault-key', bytesToBase64(vaultKey), {
    service: BIOMETRIC_SERVICE,
    accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_CURRENT_SET,
  });
}

export async function disableBiometricUnlock(): Promise<void> {
  await Keychain.resetGenericPassword({ service: BIOMETRIC_SERVICE });
}

export async function unlockWithBiometrics(): Promise<Uint8Array> {
  const credentials = await Keychain.getGenericPassword({
    service: BIOMETRIC_SERVICE,
    authenticationPrompt: { title: 'Unlock HushVault' },
  });
  if (!credentials) throw new Error('Biometric unlock is not set up');
  return base64ToBytes(credentials.password);
}

export async function biometricUnlockIsAvailable(): Promise<boolean> {
  return Keychain.getSupportedBiometryType().then(value => Boolean(value));
}
