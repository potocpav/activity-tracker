import React from "react";
import { LayoutChangeEvent } from "react-native";
import Animated, { SharedValue, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { GestureDetector, PanGesture, usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { DragState } from "./DraggableItem";

// An item's center in the grid, as laid out (without the drag's translation)
export type GridCenter = { x: number; y: number };

/** The slot nearest to the dragged item's center */
const nearestSlot = (centers: GridCenter[], numberOfItems: number, x: number, y: number): number => {
  "worklet";
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < numberOfItems; i++) {
    const c = centers[i];
    if (c === undefined) continue;
    const distance = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
};

/** Where item `index` goes while item `from` is dragged to `to`: one slot along, if it's in between */
const shiftedSlot = (index: number, from: number, to: number): number => {
  "worklet";
  if (index < from && index >= to) return index + 1;
  if (index > from && index <= to) return index - 1;
  return index;
};

/**
 * An item of a wrapping grid that is reordered by long-pressing and dragging it, in both
 * directions: the others move into the slots they'd take. The items' centers are measured
 * into `centers`, shared by the grid's items. `children` renders the item and gets the
 * drag gesture, so that the item's own presses can run alongside it. Once the reordered
 * list is committed, the owner must reset `dragState` to null in a layout effect.
 */
const DraggableGridItem = ({
  dragState,
  centers,
  onMove,
  index,
  itemKey,
  numberOfItems,
  children,
}: {
  dragState: SharedValue<DragState | null>;
  centers: SharedValue<GridCenter[]>;
  onMove: (from: number, to: number) => void;
  index: number;
  itemKey: string;
  numberOfItems: number;
  children: (dragGesture: PanGesture) => React.ReactNode;
}) => {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const isPanning = useSharedValue(false);
  const alreadyMoved = useSharedValue(false);

  const panGesture = usePanGesture({
    activateAfterLongPress: 400,
    onActivate: () => {
      isPanning.set(true);
      alreadyMoved.set(false);
    },
    onUpdate: (e) => {
      x.set(e.translationX);
      y.set(e.translationY);
      const own = centers.value[index];
      if (own === undefined) return;
      dragState.set({
        key: itemKey,
        from: index,
        to: nearestSlot(centers.value, numberOfItems, own.x + e.translationX, own.y + e.translationY),
        committed: false,
      });
    },
    onDeactivate: () => {
      isPanning.set(false);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const drag = dragState.value;
    const own = centers.value[index];
    if (isPanning.value) {
    } else if (drag === null || own === undefined) {
      x.set(0);
      y.set(0);
    } else if (drag.committed) {
      // The move is in the store; hold still until the reordered list resets the drag
    } else if (drag.key === itemKey) {
      // Dropped: into its slot, then the move is committed
      if (!alreadyMoved.value) {
        alreadyMoved.set(true);
        const target = centers.value[drag.to] ?? own;
        const spring = { stiffness: 10000, damping: 1000 };
        x.set(withSpring(target.x - own.x, spring));
        y.set(
          withSpring(target.y - own.y, spring, (finished) => {
            if (!finished) return;
            if (drag.from !== drag.to) {
              dragState.set({ ...drag, committed: true });
              scheduleOnRN(onMove, drag.from, drag.to);
            } else {
              dragState.set(null);
            }
          }),
        );
      }
    } else {
      // Another item is dragged: make room for it
      const target = centers.value[shiftedSlot(index, drag.from, drag.to)] ?? own;
      x.set(withSpring(target.x - own.x));
      y.set(withSpring(target.y - own.y));
    }
    return {
      transform: [{ translateX: x.value }, { translateY: y.value }],
      zIndex: isPanning.value ? 1000 : 0,
      opacity: isPanning.value ? 0.8 : 1,
    };
  });

  const onLayout = (e: LayoutChangeEvent) => {
    const { x: left, y: top, width, height } = e.nativeEvent.layout;
    const center = { x: left + width / 2, y: top + height / 2 };
    // On the UI thread: the items are laid out together, and reading the list here and
    // writing it back would keep only the last item's center
    centers.modify((value) => {
      "worklet";
      const next = [...value];
      next[index] = center;
      return next;
    });
  };

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={animatedStyle} onLayout={onLayout}>
        {children(panGesture)}
      </Animated.View>
    </GestureDetector>
  );
};

export default DraggableGridItem;
