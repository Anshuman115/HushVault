import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useStyles } from './useTheme';
import { Colors } from '../theme';

const SWEEP = 0.4;

/** `value` is 0 to 1; leave it out for an indeterminate bar. */
export function ProgressBar({ value }: { value?: number }) {
  const styles = useStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const sweep = useRef(new Animated.Value(0)).current;
  const indeterminate = value === undefined;

  useEffect(() => {
    if (!indeterminate) return undefined;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [indeterminate, sweep]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={
        indeterminate
          ? undefined
          : { min: 0, max: 100, now: Math.round(value * 100) }
      }
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      style={styles.track}
    >
      {indeterminate ? (
        <Animated.View
          style={[
            styles.fill,
            {
              width: width * SWEEP,
              transform: [
                {
                  translateX: sweep.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-width * SWEEP, width],
                  }),
                },
              ],
            },
          ]}
        />
      ) : (
        <View
          style={[
            styles.fill,
            { width: `${Math.min(Math.max(value, 0), 1) * 100}%` },
          ]}
        />
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    track: {
      height: 4,
      borderRadius: 2,
      overflow: 'hidden',
      backgroundColor: c.accentSoft,
    },
    fill: { height: 4, borderRadius: 2, backgroundColor: c.accent },
  });
