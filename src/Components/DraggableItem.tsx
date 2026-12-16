import React from "react";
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

/**
 * A list item of fixed height that is reordered by long-pressing and dragging it.
 * `children` renders the item and gets the drag gesture, so that the item's own presses
 * can run alongside it. Once the reordered list is committed, the owner must reset
 * `dragState` to null in a layout effect (before the items pick up their new positions).
 */
const DraggableItem = ({
  dragState,
  onMove,
  index,
  itemKey,
  itemHeight,
  numberOfItems,
  children,
}: {
  dragState: SharedValue<DragState | null>;
  // `from` and `to` are positions in the visible list
  onMove: (from: number, to: number) => void;
  // position in the visible list
  index: number;
  itemKey: string;
  itemHeight: number;
  numberOfItems: number;
  children: (dragGesture: PanGesture) => React.ReactNode;
}) => {
  const TOLERANCE = 100;
  const position = useSharedValue(0);
  const isPanning = useSharedValue(false);
  const alreadyMoved = useSharedValue(false);
  const panGesture = usePanGesture({
    activateAfterLongPress: 400,
    activeOffsetY: [-TOLERANCE, TOLERANCE],
    failOffsetX: [-TOLERANCE, TOLERANCE],
    onActivate: (e) => {
      position.set(e.translationY);
      isPanning.set(true);
      alreadyMoved.set(false);
    },
    onUpdate: (e) => {
      position.set(e.translationY);
      dragState.set({
        key: itemKey,
        from: index,
        to: Math.max(0, Math.min(numberOfItems - 1, Math.round(e.translationY / itemHeight) + index)),
        committed: false,
      });
    },
    onDeactivate: () => {
      isPanning.set(false);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const drag = dragState.value;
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
          withSpring((drag.to - drag.from) * itemHeight, { stiffness: 10000, damping: 1000 }, (finished) => {
            if (!finished) {
              return;
            }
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
      // drag in progress, but I am a non-dragged item
      if (index < drag.from && index >= drag.to) {
        position.set(withSpring(itemHeight));
      } else if (index > drag.from && index <= drag.to) {
        position.set(withSpring(-itemHeight));
      } else {
        position.set(withSpring(0));
      }
    }
    return {
      transform: [{ translateY: position.value }],
      zIndex: isPanning.value ? 1000 : 0,
    };
  });

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[animatedStyle, { height: itemHeight }]}>{children(panGesture)}</Animated.View>
    </GestureDetector>
  );
};

export default DraggableItem;
