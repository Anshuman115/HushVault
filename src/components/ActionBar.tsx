import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from './Icon';
import { useStyles, useTheme } from './useTheme';
import { ItemAction } from '../domain/itemActions';
import { Colors, size, space, typography } from '../theme';

export type BarAction =
  | ItemAction
  | 'addToFolder'
  | 'moveToFolder'
  | 'removeFromFolder';

const ACTIONS: { action: BarAction; label: string; icon: IconName }[] = [
  { action: 'upload', label: 'Upload', icon: 'cloudUpload' },
  { action: 'removeFromPhone', label: 'Remove from phone', icon: 'phoneOff' },
  { action: 'removeFromCloud', label: 'Remove from cloud', icon: 'cloudOff' },
  { action: 'addToFolder', label: 'Add to folder', icon: 'folderPlus' },
  { action: 'moveToFolder', label: 'Move to folder', icon: 'folderMove' },
  {
    action: 'removeFromFolder',
    label: 'Remove from folder',
    icon: 'folderMinus',
  },
  { action: 'deleteFromBoth', label: 'Delete', icon: 'trash' },
];

type Props = {
  /** Item actions that apply to at least one selected item. Adding to, moving and removing from a folder always apply. */
  enabled: Record<ItemAction, boolean>;
  /** The selection is inside a folder, so it can be removed from it. */
  inFolder: boolean;
  /** An action is running; nothing can be pressed. */
  busy: boolean;
  onAction: (action: BarAction) => void;
};

/** What can be done with the selection, above the bottom safe area. */
export function ActionBar({ enabled, inFolder, busy, onAction }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {ACTIONS.map(({ action, label, icon }) => {
        const leavesFolder =
          action === 'moveToFolder' || action === 'removeFromFolder';
        if (leavesFolder && !inFolder) return null;
        const folderAction = leavesFolder || action === 'addToFolder';
        const disabled = busy || (!folderAction && !enabled[action]);
        const color = action === 'deleteFromBoth' ? colors.danger : colors.text;
        return (
          <Pressable
            key={action}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onAction(action)}
            android_ripple={{ color: colors.ripple }}
            style={[styles.action, disabled && styles.disabled]}
          >
            <Icon name={icon} size={size.icon} color={color} />
            <Text style={[styles.label, { color }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.separator,
      backgroundColor: c.background,
    },
    action: {
      flex: 1,
      minHeight: size.appBar,
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: space.xs,
      paddingVertical: space.sm,
      paddingHorizontal: space.xs,
    },
    label: { ...typography.caption, textAlign: 'center' },
    disabled: { opacity: 0.4 },
  });
