import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from './Icon';
import { ListRow } from './ListRow';
import { Sheet } from './Sheet';
import { useStyles, useTheme } from './useTheme';
import { ItemAction } from '../domain/itemActions';
import { Colors, size, space, typography } from '../theme';

export type BarAction =
  | ItemAction
  | 'addToFolder'
  | 'moveToFolder'
  | 'removeFromFolder';

const ACTIONS: { action: ItemAction; label: string; icon: IconName }[] = [
  { action: 'upload', label: 'Upload', icon: 'cloudUpload' },
  { action: 'removeFromPhone', label: 'Remove from phone', icon: 'phoneOff' },
  { action: 'removeFromCloud', label: 'Remove from cloud', icon: 'cloudOff' },
  { action: 'deleteFromBoth', label: 'Delete', icon: 'trash' },
];

const MORE_ACTIONS: {
  action: BarAction;
  label: string;
  icon: IconName;
  inFolderOnly?: true;
}[] = [
  { action: 'addToFolder', label: 'Add to folder', icon: 'folderPlus' },
  {
    action: 'moveToFolder',
    label: 'Move to folder',
    icon: 'folderMove',
    inFolderOnly: true,
  },
  {
    action: 'removeFromFolder',
    label: 'Remove from folder',
    icon: 'folderMinus',
    inFolderOnly: true,
  },
  { action: 'exportToPhone', label: 'Export to phone', icon: 'export' },
];

type Props = {
  /** Item actions that apply to at least one selected item. Adding to, moving and removing from a folder always apply. */
  enabled: Record<ItemAction, boolean>;
  /** A storage space is connected; without one there is no Upload. */
  canUpload: boolean;
  /** The selection is inside a folder, so it can be removed from it. */
  inFolder: boolean;
  /** An action is running; nothing can be pressed. */
  busy: boolean;
  onAction: (action: BarAction) => void;
};

/** What can be done with the selection, above the bottom safe area. */
export function ActionBar({
  enabled,
  canUpload,
  inFolder,
  busy,
  onAction,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [moreOpen, setMoreOpen] = useState(false);
  const buttons = [
    ...ACTIONS.filter(({ action }) => canUpload || action !== 'upload').map(
      ({ action, label, icon }) => ({
        key: action,
        label,
        icon,
        disabled: busy || !enabled[action],
        color: action === 'deleteFromBoth' ? colors.danger : colors.text,
        onPress: () => onAction(action),
      }),
    ),
    {
      key: 'more',
      label: 'More',
      icon: 'more' as const,
      disabled: busy,
      color: colors.text,
      onPress: () => setMoreOpen(true),
    },
  ];
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {buttons.map(({ key, label, icon, disabled, color, onPress }) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onPress}
          android_ripple={{ color: colors.ripple }}
          style={[styles.action, disabled && styles.disabled]}
        >
          <Icon name={icon} size={size.icon} color={color} />
          <Text style={[styles.label, { color }]}>{label}</Text>
        </Pressable>
      ))}
      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)}>
        {MORE_ACTIONS.filter(row => inFolder || !row.inFolderOnly).map(
          ({ action, label, icon }) => (
            <ListRow
              key={action}
              title={label}
              leading={<Icon name={icon} color={colors.textMuted} />}
              disabled={action === 'exportToPhone' && !enabled[action]}
              onPress={() => {
                setMoreOpen(false);
                onAction(action);
              }}
            />
          ),
        )}
      </Sheet>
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
