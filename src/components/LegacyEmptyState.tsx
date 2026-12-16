import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LegacyButton as Button } from './LegacyButton';
import { BrandMark } from './BrandMark';
import { Icon } from './Icon';
import { colors, spacing, type } from '../theme';

export function LegacyEmptyState({
  onImport,
  busy,
}: {
  onImport: () => void;
  busy: boolean;
}) {
  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel="Your private space is ready. Import media to begin."
      style={styles.wrap}
    >
      <BrandMark size="standard" />
      <Text style={styles.title}>Your private space is ready.</Text>
      <Text style={styles.body}>
        Add your first photo or video. HushVault keeps a copy on this phone,
        hidden from your gallery and behind your lock. The original is not
        removed.
      </Text>
      <View style={styles.action}>
        <Button
          label="Import Media"
          onPress={onImport}
          disabled={busy}
          icon={<Icon name="import" size={18} color={colors.white} />}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    marginTop: spacing.md,
  },
  title: {
    ...type.headline,
    color: colors.textDark,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  body: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
    marginTop: spacing.sm,
    maxWidth: 310,
  },
  action: { alignSelf: 'stretch', marginTop: spacing.lg },
});
