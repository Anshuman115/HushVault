import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles } from './useTheme';
import { Colors, radii, space, typography } from '../theme';

const TOAST_MS = 2500;

const ToastContext = createContext<(message: string) => void>(() => undefined);

/** Returns a function that shows a message at the bottom; a new message replaces the current one. */
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: PropsWithChildren) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((next: string) => {
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), TOAST_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {message ? (
        <View
          pointerEvents="none"
          style={[styles.host, { paddingBottom: insets.bottom + space.xl }]}
        >
          <View style={styles.toast}>
            <Text accessibilityLiveRegion="polite" style={styles.text}>
              {message}
            </Text>
          </View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    host: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'flex-end',
      alignItems: 'center',
      paddingHorizontal: space.lg,
    },
    toast: {
      maxWidth: 480,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderRadius: radii.small,
      backgroundColor: c.text,
    },
    text: { ...typography.bodySmall, color: c.background },
  });
