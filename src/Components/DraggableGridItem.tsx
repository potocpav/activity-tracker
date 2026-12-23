import React from "react";
import { LayoutChangeEvent, View } from "react-native";
import Animated, {
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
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

type Placement = { mode: "pan" | "rest" | "hold" | "drop" | "shift"; dx: number; dy: number };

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

  const panGesture = usePanGesture({
    activateAfterLongPress: 400,
    onActivate: () => {
      isPanning.set(true);
    },
    onUpdate: (e) => {
      x.set(e.translationX);
      y.set(e.translationY);
      const own = centers.get()[index];
      if (own === undefined) return;
      dragState.set({
        key: itemKey,
        from: index,
        to: nearestSlot(centers.get(), numberOfItems, own.x + e.translationX, own.y + e.translationY),
        committed: false,
      });
    },
    onDeactivate: () => {
      isPanning.set(false);
    },
  });

  // Where the item should be, recomputed as the drag goes on; the springs start only when
  // it changes, rather than restarting on every frame of their own movement
  useAnimatedReaction(
    (): Placement => {
      const drag = dragState.get();
      const own = centers.get()[index];
      if (isPanning.get()) return { mode: "pan", dx: 0, dy: 0 };
      if (drag === null || own === undefined) return { mode: "rest", dx: 0, dy: 0 };
      if (drag.committed) return { mode: "hold", dx: 0, dy: 0 };
      if (drag.key === itemKey) {
        const target = centers.get()[drag.to] ?? own;
        return { mode: "drop", dx: target.x - own.x, dy: target.y - own.y };
      }
      const target = centers.get()[shiftedSlot(index, drag.from, drag.to)] ?? own;
      return { mode: "shift", dx: target.x - own.x, dy: target.y - own.y };
    },
    (placement, previous) => {
      if (
        previous !== null &&
        placement.mode === previous.mode &&
        placement.dx === previous.dx &&
        placement.dy === previous.dy
      ) {
        return;
      }
      if (placement.mode === "rest") {
        // Back in place at once: the reordered list puts the item where it went
        x.set(0);
        y.set(0);
      } else if (placement.mode === "shift") {
        // Another item is dragged: make room for it
        x.set(withSpring(placement.dx));
        y.set(withSpring(placement.dy));
      } else if (placement.mode === "drop") {
        // Dropped: into its slot, then the move is committed
        const drag = dragState.get();
        if (drag === null) return;
        const spring = { stiffness: 10000, damping: 1000 };
        x.set(withSpring(placement.dx, spring));
        y.set(
          withSpring(placement.dy, spring, (finished) => {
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
      // "pan": the gesture moves the item; "hold": the move is in the store, and the item
      // stays put until the reordered list resets the drag
    },
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }],
    zIndex: isPanning.get() ? 1000 : 0,
    opacity: isPanning.get() ? 0.8 : 1,
  }));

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

  // The item's position is measured outside the gesture detector, which wraps its child
  // in a view of its own: inside, every item would be at 0, 0
  return (
    <Animated.View style={animatedStyle} onLayout={onLayout}>
      <GestureDetector gesture={panGesture}>
        <View collapsable={false}>{children(panGesture)}</View>
      </GestureDetector>
    </Animated.View>
  );
};

export default DraggableGridItem;
