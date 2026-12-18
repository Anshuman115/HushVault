import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { Icon } from './Icon';
import { media, space, typography } from '../theme';

type Props = {
  name: string;
  onDetails: () => void;
  onExport: () => void;
};

/** What the viewer shows for a file it cannot display: the name, with Details and Export to take it elsewhere. */
export function CantPreviewPage({ name, onDetails, onExport }: Props) {
  return (
    <View style={styles.page}>
      <Icon name="eyeOff" size={44} color={media.foreground} />
      <Text style={styles.title} numberOfLines={2}>
        {name}
      </Text>
      <Text style={styles.text}>
        This file can't be previewed. Export it to open it in another app.
      </Text>
      <View style={styles.buttons}>
        <Button variant="tonal" label="Details" onPress={onDetails} />
        <Button variant="tonal" label="Export" onPress={onExport} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
  title: {
    ...typography.body,
    color: media.foreground,
    textAlign: 'center',
  },
  text: {
    ...typography.bodySmall,
    color: media.foreground,
    textAlign: 'center',
  },
  buttons: { flexDirection: 'row', gap: space.md },
});
