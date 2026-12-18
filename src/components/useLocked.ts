import { createContext, useContext } from 'react';

/** True while the lock screen covers the app; screens stay mounted under it. */
export const LockedContext = createContext(false);

export function useLocked() {
  return useContext(LockedContext);
}
