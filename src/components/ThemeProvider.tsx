import React, {
  PropsWithChildren,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { themes } from '../theme';
import { DEFAULT_PREFERENCES, ThemeMode } from '../domain/preferences';
import { loadPreferences, savePreferences } from '../platform/preferences';
import { ThemeContext } from './useTheme';

export function ThemeProvider({ children }: PropsWithChildren) {
  const [mode, setModeState] = useState(DEFAULT_PREFERENCES.themeMode);
  const system = useColorScheme();

  useEffect(() => {
    loadPreferences().then(preferences => setModeState(preferences.themeMode));
  }, []);

  // Native night mode drives the window and system bar backgrounds.
  useEffect(() => {
    Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    savePreferences({ themeMode: next }).catch(() => undefined);
  }, []);

  const scheme = (mode === 'system' ? system : mode) ?? 'light';
  const theme = useMemo(
    () => ({ colors: themes[scheme], scheme, mode, setMode }),
    [scheme, mode, setMode],
  );
  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
}
