import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SvgXml } from 'react-native-svg';
import { Rotation, rotationStyle, turnsSideways } from '../domain/rotation';
import { svgSize } from '../domain/viewerPage';
import { media } from '../theme';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 250;

type Props = {
  uri: string;
  /** The text of an SVG file; it is drawn instead of the image at `uri`, on white. */
  svg?: string;
  label: string;
  rotation: Rotation;
  /** Size of the area the photo fits into. */
  width: number;
  height: number;
  onTap: () => void;
  /** Reports whether the photo is zoomed in, so the pager can stop swiping. */
  onZoomChange: (zoomed: boolean) => void;
  /** The image cannot be read or decoded. Must keep its identity between renders. */
  onError: () => void;
};

/** Keeps a pan offset inside the zoomed content: no pan on an axis where the content fits. */
function limit(offset: number, scale: number, content: number, view: number) {
  'worklet';
  const max = Math.max(0, (content * scale - view) / 2);
  return Math.min(Math.max(offset, -max), max);
}

/** A photo fitted to its area (1x) with pinch zoom up to 4x, pan while zoomed and double-tap zoom. */
export function ZoomableImage({
  uri,
  svg,
  label,
  rotation,
  width,
  height,
  onTap,
  onZoomChange,
  onError,
}: Props) {
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Where the running gesture began: the transform, the image point under its focal point and the
  // pinch's own scale then.
  const start = useSharedValue({
    scale: 1,
    x: 0,
    y: 0,
    pointX: 0,
    pointY: 0,
    pinch: 1,
  });
  // The pinch focal point jumps to the remaining finger when one lifts (and to the midpoint when
  // one lands), and Android reports the pinch's first focal point one event late. So `start` is
  // captured again on the next update after any of those.
  const rebase = useSharedValue(false);

  useEffect(() => {
    if (svg === undefined) {
      Image.getSize(uri, (w, h) => setNatural({ w, h }), onError);
      return;
    }
    const size = svgSize(svg);
    if (size) setNatural(size);
    else onError();
  }, [uri, svg, onError]);
  const changeZoom = (next: boolean) => {
    setZoomed(next);
    onZoomChange(next);
  };

  // A quarter turn fits the photo with its sides swapped; fitWidth and fitHeight are the turned photo's.
  const sideways = turnsSideways(rotation);
  const shownW = natural ? (sideways ? natural.h : natural.w) : 0;
  const shownH = natural ? (sideways ? natural.w : natural.h) : 0;
  const fit = natural ? Math.min(width / shownW, height / shownH) : 0;
  const fitWidth = shownW * fit;
  const fitHeight = shownH * fit;

  const box = {
    width: sideways ? fitHeight : fitWidth,
    height: sideways ? fitWidth : fitHeight,
  };
  const turn = rotationStyle(rotation).transform;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: scale.value },
      ...turn,
    ],
  }));

  /** The image point under (focalX, focalY) stays there when the scale becomes `next`. */
  const anchor = (
    focalX: number,
    focalY: number,
    pointX: number,
    pointY: number,
    next: number,
  ) => {
    'worklet';
    return {
      x: limit(focalX - width / 2 - pointX * next, next, fitWidth, width),
      y: limit(focalY - height / 2 - pointY * next, next, fitHeight, height),
    };
  };

  const markRebase = () => {
    'worklet';
    rebase.value = true;
  };

  const pinch = Gesture.Pinch()
    .onStart(markRebase)
    .onTouchesDown(markRebase)
    .onTouchesUp(markRebase)
    .onUpdate(event => {
      if (rebase.value) {
        rebase.value = false;
        const from = { scale: scale.value, x: x.value, y: y.value };
        start.value = {
          ...from,
          pointX: (event.focalX - width / 2 - from.x) / from.scale,
          pointY: (event.focalY - height / 2 - from.y) / from.scale,
          pinch: event.scale,
        };
      }
      const from = start.value;
      const next = Math.min(
        Math.max((from.scale * event.scale) / from.pinch, 1),
        MAX_SCALE,
      );
      const offset = anchor(
        event.focalX,
        event.focalY,
        from.pointX,
        from.pointY,
        next,
      );
      scale.value = next;
      x.value = offset.x;
      y.value = offset.y;
    })
    .onFinalize(() => {
      scheduleOnRN(changeZoom, scale.value > 1);
    });

  // Only enabled while zoomed, so a pan at 1x reaches the pager's swipe.
  const pan = Gesture.Pan()
    .enabled(zoomed)
    .maxPointers(1)
    .onStart(() => {
      start.value = { ...start.value, x: x.value, y: y.value };
    })
    .onUpdate(event => {
      x.value = limit(
        start.value.x + event.translationX,
        scale.value,
        fitWidth,
        width,
      );
      y.value = limit(
        start.value.y + event.translationY,
        scale.value,
        fitHeight,
        height,
      );
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(DOUBLE_TAP_MS)
    .onEnd((event, success) => {
      if (!success) return;
      const next = scale.value > 1 ? 1 : DOUBLE_TAP_SCALE;
      const point = {
        x: (event.x - width / 2 - x.value) / scale.value,
        y: (event.y - height / 2 - y.value) / scale.value,
      };
      const offset =
        next === 1
          ? { x: 0, y: 0 }
          : anchor(event.x, event.y, point.x, point.y, next);
      scale.value = withTiming(next);
      x.value = withTiming(offset.x);
      y.value = withTiming(offset.y);
      scheduleOnRN(changeZoom, next > 1);
    });

  const singleTap = Gesture.Tap().onEnd((_event, success) => {
    if (success) scheduleOnRN(onTap);
  });

  return (
    <GestureDetector
      gesture={Gesture.Simultaneous(
        pinch,
        pan,
        Gesture.Exclusive(doubleTap, singleTap),
      )}
    >
      <View style={[styles.area, { width, height }]}>
        {!natural ? null : svg !== undefined ? (
          <Animated.View
            accessible
            accessibilityLabel={label}
            style={[styles.paper, box, style]}
          >
            <SvgXml xml={svg} width="100%" height="100%" />
          </Animated.View>
        ) : (
          <Animated.Image
            accessibilityLabel={label}
            source={{ uri }}
            resizeMethod="scale"
            style={[box, style]}
            onError={onError}
          />
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  area: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  paper: { backgroundColor: media.foreground },
});
