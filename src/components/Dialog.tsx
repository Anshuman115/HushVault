import React, { PropsWithChildren } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { useLocked } from './useLocked';
import { useStyles } from './useTheme';
import { Colors, overlayShadow, radii, space, typography } from '../theme';

type Props = PropsWithChildren<{
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  onConfirm: () => void;
  /** Without a cancel label the dialog has one button. */
  cancelLabel?: string;
  destructive?: boolean;
  onClose: () => void;
}>;

export function Dialog({
  visible,
  title,
  message,
  confirmLabel,
  onConfirm,
  cancelLabel,
  destructive,
  onClose,
  children,
}: Props) {
  const styles = useStyles(makeStyles);
  const locked = useLocked();
  return (
    <Modal
      transparent
      visible={visible && !locked}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, styles.scrim]}
        />
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          {children ? <View style={styles.body}>{children}</View> : null}
          <View style={styles.actions}>
            {cancelLabel ? (
              <Button variant="text" label={cancelLabel} onPress={onClose} />
            ) : null}
            <Button
              variant="text"
              label={confirmLabel}
              destructive={destructive}
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: space.xl,
    },
    scrim: { backgroundColor: c.scrim },
    card: {
      alignSelf: 'center',
      width: '100%',
      maxWidth: 400,
      padding: space.xl,
      paddingBottom: space.md,
      backgroundColor: c.surfaceRaised,
      borderRadius: radii.sheet,
      ...overlayShadow,
    },
    title: { ...typography.title, color: c.text },
    message: {
      ...typography.bodySmall,
      color: c.textMuted,
      marginTop: space.md,
    },
    body: { marginTop: space.lg },
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: space.sm,
      marginTop: space.xl,
    },
  });
