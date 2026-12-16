import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

const sizes = { compact: 28, standard: 56 };
const logoSource = require('../../assets/hushvault-logo.png');

// The artwork is a rounded square with a soft halo around it. Scaling it up
// and clipping to the square's corner radius leaves only the square.
const ARTWORK_SCALE = 1.27;
const ARTWORK_CORNER = 0.15;

export function BrandMark({
  size = 'standard',
}: {
  size?: keyof typeof sizes;
}) {
  const dimension = sizes[size];
  return (
    <View
      accessibilityLabel="HushVault logo"
      style={[
        styles.frame,
        {
          width: dimension,
          height: dimension,
          borderRadius: dimension * ARTWORK_CORNER,
        },
      ]}
    >
      <Image
        source={logoSource}
        resizeMode="cover"
        style={{
          width: dimension * ARTWORK_SCALE,
          height: dimension * ARTWORK_SCALE,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
