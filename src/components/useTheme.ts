import { createContext, useContext, useMemo } from 'react';
import { Colors, themes } from '../theme';
import { DEFAULT_PREFERENCES, ThemeMode } from '../domain/preferences';

export type Theme = {
  colors: Colors;
  scheme: 'light' | 'dark';
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
};

export const ThemeContext = createContext<Theme>({
  colors: themes.light,
  scheme: 'light',
  mode: DEFAULT_PREFERENCES.themeMode,
  setMode: () => undefined,
});

export function useTheme() {
  return useContext(ThemeContext);
}

/** Builds a screen's StyleSheet once per color set. `make` must be a module-level function. */
export function useStyles<T>(make: (colors: Colors) => T): T {
  const { colors } = useTheme();
  return useMemo(() => make(colors), [make, colors]);
}
