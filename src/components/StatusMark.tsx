import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, IconName } from './Icon';
import { media } from '../theme';

export const MARKS = {
  onPhone: { icon: 'phone', label: 'On this phone' },
  uploaded: { icon: 'cloudCheck', label: 'On phone and in cloud' },
  cloudOnly: { icon: 'cloud', label: 'Cloud only' },
  uploading: { icon: 'upload', label: 'Uploading' },
  waiting: { icon: 'clock', label: 'Waiting' },
} satisfies Record<string, { icon: IconName; label: string }>;

export type ItemStatus = keyof typeof MARKS;

/** Small icon drawn over a thumbnail. */
export function StatusMark({ status }: { status: ItemStatus }) {
  return (
    <View accessibilityLabel={MARKS[status].label} style={styles.mark}>
      <Icon name={MARKS[status].icon} size={14} color={media.foreground} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: media.shade,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
