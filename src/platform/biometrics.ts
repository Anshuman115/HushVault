import * as Keychain from 'react-native-keychain';
import { base64ToBytes, bytesToBase64 } from '../crypto/encoding';

const BIOMETRIC_SERVICE = 'com.hushvault.biometric-key';

// Android reports a dismissed system prompt as E_CRYPTO_FAILED with BiometricPrompt
// error 10 (user canceled) or 13 (negative button).
const PROMPT_CANCELLED = /^code: (10|13),/;

function promptWasCancelled(error: unknown) {
  return error instanceof Error && PROMPT_CANCELLED.test(error.message);
}

/** False when the user dismissed the system prompt. */
export async function enableBiometricUnlock(
  vaultKey: Uint8Array,
): Promise<boolean> {
  try {
    await Keychain.setGenericPassword('vault-key', bytesToBase64(vaultKey), {
      service: BIOMETRIC_SERVICE,
      accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_CURRENT_SET,
      authenticationPrompt: { title: 'Turn on fingerprint unlock' },
    });
    return true;
  } catch (error) {
    if (promptWasCancelled(error)) return false;
    throw error;
  }
}

export async function disableBiometricUnlock(): Promise<void> {
  await Keychain.resetGenericPassword({ service: BIOMETRIC_SERVICE });
}

/** The vault key, or null when the user dismissed the system prompt. */
export async function unlockWithBiometrics(): Promise<Uint8Array | null> {
  try {
    const credentials = await Keychain.getGenericPassword({
      service: BIOMETRIC_SERVICE,
      authenticationPrompt: { title: 'Unlock HushVault' },
    });
    if (!credentials) throw new Error('Biometric unlock is not set up');
    return base64ToBytes(credentials.password);
  } catch (error) {
    if (promptWasCancelled(error)) return null;
    throw error;
  }
}

export async function biometricsAreSupported(): Promise<boolean> {
  return Boolean(await Keychain.getSupportedBiometryType());
}

export function biometricUnlockIsEnabled(): Promise<boolean> {
  return Keychain.hasGenericPassword({ service: BIOMETRIC_SERVICE });
}

export async function biometricUnlockIsAvailable(): Promise<boolean> {
  return (await biometricsAreSupported()) && biometricUnlockIsEnabled();
}
