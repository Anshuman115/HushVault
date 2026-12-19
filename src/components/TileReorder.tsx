import React, {
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FlatList, LayoutChangeEvent, StyleSheet } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { gridIndexAt, moveIdTo } from '../domain/galleryOrder';
import { TILE_GAP } from './GalleryTile';

// Just after a tile's own long press time, so a press that stays still is clearly a hold.
const DRAG_DELAY_MS = 600;
const LIFT_SCALE = 1.05;
const LIFT_MS = 120;
const SHIFT_MS = 150;
// The finger this close to the top or bottom edge of the grid scrolls it, faster the closer it is.
const EDGE_ZONE = 60;
const MAX_SCROLL_STEP = 20;
const SCROLL_TICK_MS = 16;

/** What the UI thread draws while a tile is dragged; the JS thread only sets it. */
type Motion = {
  /** The index the dragged tile was lifted from and the index it would drop on; -1 when nothing is dragged. */
  from: SharedValue<number>;
  to: SharedValue<number>;
  fingerX: SharedValue<number>;
  fingerY: SharedValue<number>;
  /** Where in the tile the finger holds it. */
  grabX: SharedValue<number>;
  grabY: SharedValue<number>;
  lift: SharedValue<number>;
};

type Params = {
  enabled: boolean;
  /** The ids of the grid in the order shown. */
  ids: string[];
  columns: number;
  edge: number;
  list: RefObject<FlatList<any> | null>;
  /** The list's scroll offset, kept current by the list's onScroll. */
  scrollY: RefObject<number>;
  /** A short buzz for the pick-up and the drop. */
  onTick: () => void;
  /** A long press that was dropped where it started. */
  onHold: (id: string) => void;
  /** Called once per drop that moved the tile, with `ids` in the new order. */
  onReorder: (ids: string[]) => Promise<void>;
};

/**
 * Long-press a tile and drag it to another place in the grid. The lifted tile is a copy drawn above the list that
 * follows the finger on the UI thread; the tiles of the list shift live around the slot it would take (see
 * `ReorderSlot`), so only the tiles in view move and the list stays virtualised. Near the top or bottom edge the list
 * scrolls. The drop calls `onReorder` once.
 */
export function useTileReorder({
  enabled,
  ids,
  columns,
  edge,
  list,
  scrollY,
  onTick,
  onHold,
  onReorder,
}: Params) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const fingerX = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const grabX = useSharedValue(0);
  const grabY = useSharedValue(0);
  const lift = useSharedValue(0);
  const motion = useMemo<Motion>(
    () => ({ from, to, fingerX, fingerY, grabX, grabY, lift }),
    [from, to, fingerX, fingerY, grabX, grabY, lift],
  );
  const [liftedId, setLiftedId] = useState<string | null>(null);
  // The handlers are made once; they read the latest props from here.
  const latest = useRef({ ids, columns, edge, onTick, onHold, onReorder });
  latest.current = { ids, columns, edge, onTick, onHold, onReorder };
  const viewport = useRef({ height: 0, content: 0 });
  const drag = useRef<{
    id: string;
    from: number;
    to: number;
    x: number;
    y: number;
  } | null>(null);
  const scrollTimer = useRef<ReturnType<typeof setInterval>>(undefined);

  const stopScrolling = useCallback(
    () => clearInterval(scrollTimer.current),
    [],
  );
  useEffect(() => stopScrolling, [stopScrolling]);

  // The slot under the finger, which follows the list as it scrolls beneath it.
  const retarget = useCallback(() => {
    const current = drag.current!;
    const { ids: shown, columns: count, edge: size } = latest.current;
    const slot = Math.min(
      Math.max(
        gridIndexAt(
          current.x,
          current.y + scrollY.current,
          count,
          size + TILE_GAP,
        ),
        0,
      ),
      shown.length - 1,
    );
    if (slot === current.to) return;
    current.to = slot;
    to.value = slot;
  }, [scrollY, to]);

  const scrollTick = useCallback(() => {
    const { height, content } = viewport.current;
    const { y } = drag.current!;
    // From -1 at the top edge or beyond to 1 at the bottom edge or beyond, 0 away from both.
    const pull =
      Math.min(
        Math.max(
          Math.max(y - (height - EDGE_ZONE), 0) - Math.max(EDGE_ZONE - y, 0),
          -EDGE_ZONE,
        ),
        EDGE_ZONE,
      ) / EDGE_ZONE;
    const offset = Math.min(
      Math.max(scrollY.current + pull * MAX_SCROLL_STEP, 0),
      Math.max(content - height, 0),
    );
    if (offset === scrollY.current) return;
    scrollY.current = offset;
    list.current?.scrollToOffset({ offset, animated: false });
    retarget();
  }, [list, retarget, scrollY]);

  const begin = useCallback(
    (x: number, y: number) => {
      const {
        ids: shown,
        columns: count,
        edge: size,
        onTick: tick,
      } = latest.current;
      const stride = size + TILE_GAP;
      const content = y + scrollY.current;
      const index = gridIndexAt(x, content, count, stride);
      if (index < 0 || index >= shown.length) return;
      drag.current = { id: shown[index], from: index, to: index, x, y };
      grabX.value = x - (index % count) * stride;
      grabY.value = content - Math.floor(index / count) * stride;
      from.value = index;
      to.value = index;
      lift.value = withTiming(1, { duration: LIFT_MS });
      setLiftedId(shown[index]);
      tick();
      scrollTimer.current = setInterval(scrollTick, SCROLL_TICK_MS);
    },
    [from, grabX, grabY, lift, scrollTick, scrollY, to],
  );

  const move = useCallback(
    (x: number, y: number) => {
      if (!drag.current) return;
      drag.current.x = x;
      drag.current.y = y;
      retarget();
    },
    [retarget],
  );

  const finish = useCallback(
    (success: boolean) => {
      const dropped = drag.current;
      if (!dropped) return;
      drag.current = null;
      stopScrolling();
      const { ids: shown, onTick: tick, onHold: hold } = latest.current;
      const settle = () => {
        from.value = -1;
        to.value = -1;
        lift.value = 0;
        setLiftedId(null);
      };
      if (!success) {
        settle();
      } else if (dropped.to === dropped.from) {
        settle();
        hold(dropped.id);
      } else {
        tick();
        latest.current
          .onReorder(moveIdTo(shown, dropped.id, dropped.to))
          .finally(settle);
      }
    },
    [from, lift, stopScrolling, to],
  );

  // The new order lands with the same commit that puts the other tiles back in their places.
  useLayoutEffect(() => {
    if (!drag.current) {
      from.value = -1;
      to.value = -1;
    }
  }, [ids, from, to]);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .maxPointers(1)
        .activateAfterLongPress(DRAG_DELAY_MS)
        .onStart(event => {
          fingerX.value = event.x;
          fingerY.value = event.y;
          scheduleOnRN(begin, event.x, event.y);
        })
        .onUpdate(event => {
          fingerX.value = event.x;
          fingerY.value = event.y;
          scheduleOnRN(move, event.x, event.y);
        })
        .onEnd((_event, success) => {
          scheduleOnRN(finish, success);
        }),
    [enabled, fingerX, fingerY, begin, move, finish],
  );

  return {
    gesture,
    motion,
    liftedId,
    onLayout: (event: LayoutChangeEvent) => {
      viewport.current.height = event.nativeEvent.layout.height;
    },
    onContentSizeChange: (_width: number, height: number) => {
      viewport.current.content = height;
    },
  };
}

type SlotProps = {
  index: number;
  columns: number;
  /** The distance between neighbouring tiles. */
  stride: number;
  motion: Motion;
  children: ReactNode;
};

/** A tile of the list: while another tile is dragged it moves into the place the drop would leave it. */
export function ReorderSlot({
  index,
  columns,
  stride,
  motion,
  children,
}: SlotProps) {
  const { from, to } = motion;
  const style = useAnimatedStyle(() => {
    const lifted = from.value;
    const target = to.value;
    let slot = index;
    if (lifted < target && index > lifted && index <= target) slot = index - 1;
    else if (lifted > target && index >= target && index < lifted)
      slot = index + 1;
    const x = ((slot % columns) - (index % columns)) * stride;
    const y =
      (Math.floor(slot / columns) - Math.floor(index / columns)) * stride;
    // The lifted tile's own place is empty: its copy is the one drawn.
    return {
      opacity: index === lifted ? 0 : 1,
      transform: [
        { translateX: lifted < 0 ? 0 : withTiming(x, { duration: SHIFT_MS }) },
        { translateY: lifted < 0 ? 0 : withTiming(y, { duration: SHIFT_MS }) },
      ],
    };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

type LiftedProps = { motion: Motion; edge: number; children: ReactNode };

/** The dragged tile, drawn above the list under the finger. */
export function LiftedTile({ motion, edge, children }: LiftedProps) {
  const { fingerX, fingerY, grabX, grabY, lift } = motion;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: fingerX.value - grabX.value },
      { translateY: fingerY.value - grabY.value },
      { scale: 1 + (LIFT_SCALE - 1) * lift.value },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.lifted, { width: edge, height: edge }, style]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lifted: {
    position: 'absolute',
    left: 0,
    top: 0,
    boxShadow: '0px 4px 12px rgba(0, 0, 0, 0.35)',
    elevation: 12,
  },
});
