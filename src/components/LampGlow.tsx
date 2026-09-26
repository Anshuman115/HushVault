import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme';

const DefsAny = Defs as unknown as React.ComponentType<{
  children?: React.ReactNode;
}>;

export function LampGlow({
  height = 360,
  intensity = 0.26,
  top = -130,
}: {
  height?: number;
  intensity?: number;
  top?: number;
}) {
  return (
    <View pointerEvents="none" style={[styles.wrap, { top, height }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 360"
        preserveAspectRatio="xMidYMid slice"
      >
        <DefsAny>
          <RadialGradient id="lamp" cx="50%" cy="42%" r="58%">
            <Stop
              offset="0%"
              stopColor={colors.brass}
              stopOpacity={intensity}
            />
            <Stop
              offset="45%"
              stopColor={colors.brass}
              stopOpacity={intensity * 0.42}
            />
            <Stop offset="100%" stopColor={colors.ground} stopOpacity={0} />
          </RadialGradient>
        </DefsAny>
        <Rect x="0" y="0" width="390" height="360" fill="url(#lamp)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 0,
  },
});
