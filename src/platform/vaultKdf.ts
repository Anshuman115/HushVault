import { NativeModules } from 'react-native';

type NativeVaultKdf = {
  scrypt(
    passwordUtf8Base64: string,
    saltBase64: string,
    N: number,
    r: number,
    p: number,
    dkLen: number,
  ): Promise<string>;
};

const native = NativeModules.VaultKdf as NativeVaultKdf;

export type ScryptParams = { N: number; r: number; p: number; dkLen: number };

export function scrypt(
  passwordUtf8Base64: string,
  saltBase64: string,
  { N, r, p, dkLen }: ScryptParams,
): Promise<string> {
  return native.scrypt(passwordUtf8Base64, saltBase64, N, r, p, dkLen);
}
