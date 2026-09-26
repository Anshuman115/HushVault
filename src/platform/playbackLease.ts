export function createPlaybackLease() {
  let generation = 0;
  return {
    invalidate: () => {
      generation += 1;
    },
    capture: () => generation,
    isCurrent: (token: number) => token === generation,
  };
}
