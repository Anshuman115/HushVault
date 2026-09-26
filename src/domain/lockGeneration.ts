export type LockGeneration = {
  lock(): number;
  beginUnlock(): number;
  canAccept(generation: number, foreground: boolean): boolean;
};

export function createLockGeneration(): LockGeneration {
  let generation = 0;

  return {
    lock: () => ++generation,
    beginUnlock: () => generation,
    canAccept: (value, foreground) => foreground && value === generation,
  };
}
