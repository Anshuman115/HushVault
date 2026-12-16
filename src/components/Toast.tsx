import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles, useTheme } from './useTheme';
import { Colors, radii, space, typography } from '../theme';

const TOAST_MS = 2500;

const ToastContext = createContext<
  (message: string, working?: boolean) => void
>(() => undefined);

/**
 * Returns a function that shows a message at the bottom; a new message replaces the current one.
 * A working message shows a spinner and stays until the next message replaces it.
 */
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: PropsWithChildren) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [shown, setShown] = useState<{
    message: string;
    working: boolean;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((message: string, working = false) => {
    clearTimeout(timer.current);
    setShown({ message, working });
    if (!working) timer.current = setTimeout(() => setShown(null), TOAST_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {shown ? (
        <View
          pointerEvents="none"
          style={[styles.host, { paddingBottom: insets.bottom + space.xl }]}
        >
          <View style={styles.toast}>
            {shown.working ? (
              <ActivityIndicator color={colors.background} size="small" />
            ) : null}
            <Text accessibilityLiveRegion="polite" style={styles.text}>
              {shown.message}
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
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      borderRadius: radii.small,
      backgroundColor: c.text,
    },
    text: { ...typography.bodySmall, color: c.background },
  });
