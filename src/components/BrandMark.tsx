import React from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { colors } from '../theme';

type Props = {
  size?: 'compact' | 'standard' | 'large';
  tone?: 'light' | 'dark';
};

const sizes = { compact: 28, standard: 64, large: 88 };
const logoSource =
  Platform.OS === 'web'
    ? { uri: '/hushvault-logo.png' }
    : require('../../assets/hushvault-logo.png');

export function BrandMark({ size = 'standard', tone = 'light' }: Props) {
  const dimension = sizes[size];
  return (
    <View
      accessibilityLabel="HushVault logo"
      style={[
        styles.frame,
        { width: dimension, height: dimension },
        tone === 'dark' && styles.darkFrame,
      ]}
    >
      <Image source={logoSource} resizeMode="contain" style={styles.image} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.paper,
  },
  darkFrame: { backgroundColor: colors.forest },
  image: { width: '100%', height: '100%' },
});
