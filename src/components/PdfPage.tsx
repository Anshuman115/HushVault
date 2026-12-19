import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  Image,
  PixelRatio,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useLocked } from './useLocked';
import {
  closePdf,
  LibraryItem,
  openPdf,
  renderPdfPage,
} from '../platform/localLibrary';
import { media, size, space } from '../theme';

const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
/** The widest page drawn; zooming further enlarges it. */
const MAX_RENDER_PX = 2400;

type PageSize = { w: number; h: number };

type Props = {
  item: LibraryItem;
  width: number;
  height: number;
  onTap: () => void;
  /** Reports whether the document is zoomed in, so the pager can stop swiping. */
  onZoomChange: (zoomed: boolean) => void;
  /** The file cannot be shown; the viewer swaps this page for the "can't preview" page. */
  onFail: (id: string) => void;
};

/**
 * A PDF as a vertical list of pages drawn natively as the list scrolls to them. Zoom widens the pages,
 * which are then drawn again at that width, and a horizontal scroll pans across them. The PDF is closed,
 * and the pages drawn from it deleted, when the page unmounts or the vault locks; unlocking reopens it at the
 * same scroll position and zoom.
 */
export function PdfPage({
  item,
  width,
  height,
  onTap,
  onZoomChange,
  onFail,
}: Props) {
  const insets = useSafeAreaInsets();
  const locked = useLocked();
  const [sizes, setSizes] = useState<PageSize[] | null>(null);
  const [zoom, setZoom] = useState(1);
  const live = useSharedValue(1);
  const list = useRef<FlatList<PageSize>>(null);
  const pan = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // The scroll position, and where each axis scrolls to once its content has the new size: a scroll
  // before that is clamped to the old size.
  const offset = useRef({ x: 0, y: 0 });
  const target = useRef<{ x?: number; y?: number }>({});
  // The parent may pass a new function every render; the latest is called without re-running the zoom effect.
  const zoomChanged = useRef(onZoomChange);
  zoomChanged.current = onZoomChange;
  const { id } = item;

  useEffect(() => {
    if (locked) return undefined;
    let open = true;
    openPdf(id).then(
      pages => {
        if (!open) return;
        // A reopen after a lock returns to where the reader was; a first open scrolls to 0.
        target.current = { ...offset.current };
        setSizes(pages);
      },
      () => open && onFail(id),
    );
    return () => {
      open = false;
      setSizes(null);
      closePdf();
    };
  }, [id, locked, onFail]);

  const top = insets.top + size.appBar;
  const viewHeight = height - top;
  const contentWidth = width * zoom;
  // Where each page starts; page heights follow the pages' own shapes, so the list can jump to any offset.
  const layout = useMemo(() => {
    let start = 0;
    return (sizes ?? []).map(page => {
      const length = (contentWidth * page.h) / page.w + space.xs;
      start += length;
      return { length, offset: start - length };
    });
  }, [sizes, contentWidth]);

  useLayoutEffect(() => {
    live.value = 1;
    zoomChanged.current(zoom > 1);
  }, [zoom, live]);

  // The zoom keeps the middle of the screen where it is.
  const zoomTo = useCallback(
    (to: number) => {
      const next = Math.min(Math.max(to, 1), MAX_ZOOM);
      if (next === zoom) {
        live.value = 1;
        return;
      }
      const ratio = next / zoom;
      const { x, y } = offset.current;
      target.current = {
        x: (x + width / 2) * ratio - width / 2,
        y: (y + viewHeight / 2) * ratio - viewHeight / 2,
      };
      setZoom(next);
    },
    [zoom, live, width, viewHeight],
  );

  const gesture = Gesture.Simultaneous(
    Gesture.Pinch()
      .onUpdate(event => {
        live.value = Math.min(Math.max(event.scale, 1 / zoom), MAX_ZOOM / zoom);
      })
      .onEnd(() => scheduleOnRN(zoomTo, zoom * live.value)),
    Gesture.Exclusive(
      Gesture.Tap()
        .numberOfTaps(2)
        .onEnd((_event, success) => {
          if (success) scheduleOnRN(zoomTo, zoom > 1 ? 1 : DOUBLE_TAP_ZOOM);
        }),
      Gesture.Tap().onEnd((_event, success) => {
        if (success) scheduleOnRN(onTap);
      }),
    ),
  );
  const pinching = useAnimatedStyle(() => ({
    transform: [{ scale: live.value }],
  }));

  if (locked || !sizes) return null;
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.area, { paddingTop: top }, pinching]}>
        <ScrollView
          ref={pan}
          horizontal
          bounces={false}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onContentSizeChange={() => {
            if (target.current.x === undefined) return;
            pan.current?.scrollTo({ x: target.current.x, animated: false });
            target.current.x = undefined;
          }}
          onScroll={event => {
            offset.current.x = event.nativeEvent.contentOffset.x;
          }}
        >
          <FlatList
            ref={list}
            data={sizes}
            style={{ width: contentWidth, height: viewHeight }}
            keyExtractor={(_page, index) => String(index)}
            getItemLayout={(_data, index) => ({ ...layout[index], index })}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            windowSize={5}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onContentSizeChange={() => {
              if (target.current.y === undefined) return;
              list.current?.scrollToOffset({
                offset: target.current.y,
                animated: false,
              });
              target.current.y = undefined;
            }}
            onScroll={event => {
              offset.current.y = event.nativeEvent.contentOffset.y;
            }}
            renderItem={({ index }) => (
              <Page
                id={id}
                index={index}
                count={sizes.length}
                width={contentWidth}
                height={layout[index].length - space.xs}
                onFail={onFail}
              />
            )}
          />
        </ScrollView>
      </Animated.View>
    </GestureDetector>
  );
}

type PageProps = {
  id: string;
  index: number;
  count: number;
  width: number;
  height: number;
  onFail: (id: string) => void;
};

/** One white page; the drawing replaces it when ready and the old drawing stays until the new one is. */
function Page({ id, index, count, width, height, onFail }: PageProps) {
  const [uri, setUri] = useState<string | null>(null);
  const drawWidth = Math.min(
    Math.round(width * PixelRatio.get()),
    MAX_RENDER_PX,
  );

  useEffect(() => {
    let live = true;
    renderPdfPage(id, index, drawWidth).then(
      file => live && setUri(file),
      () => live && onFail(id),
    );
    return () => {
      live = false;
    };
  }, [id, index, drawWidth, onFail]);

  return (
    <View style={[styles.page, { width, height }]}>
      {uri ? (
        <Image
          accessibilityLabel={`Page ${index + 1} of ${count}`}
          source={{ uri }}
          resizeMethod="resize"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  page: { backgroundColor: media.foreground, marginBottom: space.xs },
});
