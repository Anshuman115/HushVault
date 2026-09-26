import React, { PropsWithChildren, createContext, useContext } from 'react';

export type SafeAreaInsets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

const zeroInsets: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export const initialWindowMetrics = null;
export const SafeAreaInsetsContext = createContext<SafeAreaInsets>(zeroInsets);

export function SafeAreaProvider({ children }: PropsWithChildren) {
  return (
    <SafeAreaInsetsContext.Provider value={zeroInsets}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}

export function useSafeAreaInsets(): SafeAreaInsets {
  return useContext(SafeAreaInsetsContext);
}
