import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { Icon, IconName } from './Icon';
import { useStyles, useTheme } from './useTheme';
import { Colors, space, typography } from '../theme';

type Props = {
  icon: IconName;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
};

export function EmptyState({ icon, title, message, action }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <Icon name={icon} size={40} color={colors.textFaint} strokeWidth={1.5} />
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {action ? (
        <View style={styles.action}>
          <Button
            variant="tonal"
            label={action.label}
            onPress={action.onPress}
          />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    wrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: space.xl,
      gap: space.sm,
    },
    title: {
      ...typography.title,
      color: c.text,
      textAlign: 'center',
      marginTop: space.sm,
    },
    message: {
      ...typography.bodySmall,
      color: c.textMuted,
      textAlign: 'center',
      maxWidth: 320,
    },
    action: { marginTop: space.lg },
  });
