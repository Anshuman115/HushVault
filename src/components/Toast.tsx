import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles, useTheme } from './useTheme';
import { Colors, radii, size, space, typography } from '../theme';

const TOAST_MS = 2500;
const ACTION_TOAST_MS = 5000;

export type ToastOptions = {
  /** Shows a spinner and stays until the next message replaces it. */
  working?: boolean;
  /** Shows a button at the end; the message stays longer and pressing the button hides it and runs `onPress`. */
  action?: { label: string; onPress: () => void };
};

const ToastContext = createContext<
  (message: string, options?: ToastOptions) => void
>(() => undefined);

/** Returns a function that shows a message at the bottom; a new message replaces the current one. */
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: PropsWithChildren) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [shown, setShown] = useState<
    ({ message: string } & ToastOptions) | null
  >(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((message: string, options: ToastOptions = {}) => {
    clearTimeout(timer.current);
    setShown({ message, ...options });
    if (!options.working)
      timer.current = setTimeout(
        () => setShown(null),
        options.action ? ACTION_TOAST_MS : TOAST_MS,
      );
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {shown ? (
        <View
          pointerEvents="box-none"
          style={[styles.host, { paddingBottom: insets.bottom + space.xl }]}
        >
          <View style={styles.toast}>
            {shown.working ? (
              <ActivityIndicator color={colors.background} size="small" />
            ) : null}
            <Text accessibilityLiveRegion="polite" style={styles.text}>
              {shown.message}
            </Text>
            {shown.action ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={shown.action.label}
                onPress={() => {
                  clearTimeout(timer.current);
                  setShown(null);
                  shown.action!.onPress();
                }}
                style={styles.action}
              >
                <Text style={styles.actionLabel}>{shown.action.label}</Text>
              </Pressable>
            ) : null}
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
    text: { flexShrink: 1, ...typography.bodySmall, color: c.background },
    action: {
      minHeight: size.touchTarget,
      justifyContent: 'center',
      marginVertical: -space.md,
      paddingHorizontal: space.sm,
    },
    actionLabel: {
      ...typography.labelLarge,
      color: c.background,
      textDecorationLine: 'underline',
    },
  });
