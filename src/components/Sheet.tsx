import React, { PropsWithChildren } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles } from './useTheme';
import { Colors, overlayShadow, radii, space } from '../theme';

type Props = PropsWithChildren<{ visible: boolean; onClose: () => void }>;

/** Bottom sheet. The scrim and the system Back button both call `onClose`. */
export function Sheet({ visible, onClose, children }: Props) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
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
        <View
          style={[styles.sheet, { paddingBottom: insets.bottom + space.sm }]}
        >
          <View style={styles.handle} />
          {children}
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end' },
    scrim: { backgroundColor: c.scrim },
    sheet: {
      maxHeight: '85%',
      backgroundColor: c.surfaceRaised,
      borderTopLeftRadius: radii.sheet,
      borderTopRightRadius: radii.sheet,
      ...overlayShadow,
    },
    handle: {
      alignSelf: 'center',
      width: 32,
      height: 4,
      borderRadius: 2,
      marginTop: space.sm,
      backgroundColor: c.outline,
    },
  });
