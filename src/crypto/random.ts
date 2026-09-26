export type RandomBytes = (length: number) => Uint8Array;

export const secureRandomBytes: RandomBytes = length => {
  const bytes = new Uint8Array(length);
  const cryptoApi = (
    globalThis as {
      crypto?: { getRandomValues: (bytes: Uint8Array) => Uint8Array };
    }
  ).crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error('Secure random number generation is unavailable');
  }
  cryptoApi.getRandomValues(bytes);
  return bytes;
};
