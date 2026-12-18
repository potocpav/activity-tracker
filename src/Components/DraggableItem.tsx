import React from "react";
import { LayoutChangeEvent } from "react-native";
import Animated, { SharedValue, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { GestureDetector, PanGesture, usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";

// The drag in progress, or the drop waiting for the list to be reordered.
export type DragState = {
  // the dragged item's key; positions shift once the list is reordered, so the dragged
  // item must not be identified by its position
  key: string;
  // positions in the visible list
  from: number;
  to: number;
  // the move has been sent to the store; items hold still until the list re-renders
  committed: boolean;
};

/** The size of item `i`: from the measured sizes, or the fixed size */
const sizeOf = (sizes: number[] | null, itemSize: number, i: number): number => {
  "worklet";
  return sizes === null ? itemSize : (sizes[i] ?? 0);
};

/** Where the dragged item lands: with fixed sizes by whole steps, else past the centers it crosses */
const dropTarget = (
  sizes: number[] | null,
  itemSize: number,
  numberOfItems: number,
  from: number,
  translation: number,
): number => {
  "worklet";
  if (sizes === null) {
    return Math.max(0, Math.min(numberOfItems - 1, Math.round(translation / itemSize) + from));
  }
  let offset = 0;
  const centers: number[] = [];
  for (let i = 0; i < numberOfItems; i++) {
    centers.push(offset + sizeOf(sizes, itemSize, i) / 2);
    offset += sizeOf(sizes, itemSize, i);
  }
  const center = centers[from] + translation;
  let to = 0;
  for (let i = 0; i < numberOfItems; i++) {
    if (i !== from && centers[i] < center) to++;
  }
  return to;
};

/** How far the dragged item moves when it lands: the sizes of the items it passes */
const dropDistance = (sizes: number[] | null, itemSize: number, from: number, to: number): number => {
  "worklet";
  let distance = 0;
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
    if (i !== from) distance += sizeOf(sizes, itemSize, i);
  }
  return to > from ? distance : -distance;
};

/**
 * A list item that is reordered by long-pressing and dragging it: of a fixed height in a
 * vertical list, or, given `sizes`, of its own measured size, e.g. in a horizontal row.
 * `children` renders the item and gets the drag gesture, so that the item's own presses
 * can run alongside it. Once the reordered list is committed, the owner must reset
 * `dragState` to null in a layout effect (before the items pick up their new positions).
 */
const DraggableItem = ({
  dragState,
  onMove,
  index,
  itemKey,
  itemHeight = 0,
  sizes,
  horizontal = false,
  numberOfItems,
  handle = false,
  children,
}: {
  dragState: SharedValue<DragState | null>;
  // `from` and `to` are positions in the visible list
  onMove: (from: number, to: number) => void;
  // position in the visible list
  index: number;
  itemKey: string;
  // The fixed size of every item, unless `sizes` is given
  itemHeight?: number;
  // The items' measured sizes along the list, by position, shared by the list's items
  sizes?: SharedValue<number[]>;
  horizontal?: boolean;
  numberOfItems: number;
  // Dragged by a handle, at once rather than after a long press: `children` puts the
  // gesture on the handle with its own GestureDetector
  handle?: boolean;
  children: (dragGesture: PanGesture) => React.ReactNode;
}) => {
  const TOLERANCE = 100;
  const position = useSharedValue(0);
  const isPanning = useSharedValue(false);
  const alreadyMoved = useSharedValue(false);
  const measured = sizes ?? null;
  const along: [number, number] = handle ? [-4, 4] : [-TOLERANCE, TOLERANCE];
  const across: [number, number] = [-TOLERANCE, TOLERANCE];
  const panGesture = usePanGesture({
    activateAfterLongPress: handle ? 0 : 400,
    activeOffsetX: horizontal ? along : undefined,
    activeOffsetY: horizontal ? undefined : along,
    failOffsetX: horizontal ? undefined : across,
    failOffsetY: horizontal ? across : undefined,
    onActivate: (e) => {
      position.set(horizontal ? e.translationX : e.translationY);
      isPanning.set(true);
      alreadyMoved.set(false);
    },
    onUpdate: (e) => {
      const translation = horizontal ? e.translationX : e.translationY;
      position.set(translation);
      dragState.set({
        key: itemKey,
        from: index,
        to: dropTarget(measured === null ? null : measured.value, itemHeight, numberOfItems, index, translation),
        committed: false,
      });
    },
    onDeactivate: () => {
      isPanning.set(false);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const drag = dragState.value;
    const sizesNow = measured === null ? null : measured.value;
    if (isPanning.value) {
    } else if (drag === null) {
      position.set(0);
    } else if (drag.committed) {
      // The move is in the store; hold still until the reordered list resets the drag.
      // Recomputing here would apply the old positions to the reordered items.
    } else if (drag.key === itemKey) {
      // dropped
      if (!alreadyMoved.value) {
        alreadyMoved.set(true);
        position.set(
          withSpring(
            dropDistance(sizesNow, itemHeight, drag.from, drag.to),
            { stiffness: 10000, damping: 1000 },
            (finished) => {
              if (!finished) {
                return;
              }
              if (drag.from !== drag.to) {
                dragState.set({ ...drag, committed: true });
                scheduleOnRN(onMove, drag.from, drag.to);
              } else {
                dragState.set(null);
              }
            },
          ),
        );
      }
    } else {
      // drag in progress, but I am a non-dragged item: make room for the dragged one
      const draggedSize = sizeOf(sizesNow, itemHeight, drag.from);
      if (index < drag.from && index >= drag.to) {
        position.set(withSpring(draggedSize));
      } else if (index > drag.from && index <= drag.to) {
        position.set(withSpring(-draggedSize));
      } else {
        position.set(withSpring(0));
      }
    }
    return {
      transform: horizontal ? [{ translateX: position.value }] : [{ translateY: position.value }],
      zIndex: isPanning.value ? 1000 : 0,
    };
  });

  const onLayout = (e: LayoutChangeEvent) => {
    if (sizes === undefined) return;
    const size = horizontal ? e.nativeEvent.layout.width : e.nativeEvent.layout.height;
    const next = [...sizes.get()];
    next[index] = size;
    sizes.set(next);
  };

  const item = (
    <Animated.View style={[animatedStyle, sizes === undefined ? { height: itemHeight } : null]} onLayout={onLayout}>
      {children(panGesture)}
    </Animated.View>
  );
  return handle ? item : <GestureDetector gesture={panGesture}>{item}</GestureDetector>;
};

export default DraggableItem;
