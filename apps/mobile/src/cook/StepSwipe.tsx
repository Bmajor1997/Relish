import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PanResponder, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { is_swipe, swipe_step } from "./swipeRules";

/** How far a new step slides in. */
const ENTER = 48;

/**
 * The cooking step, turned like a page: one swipe to the left is the next step, to the right the one before, and never
 * more than one step for each swipe. It takes only clearly sideways touches, so the step still scrolls and its buttons
 * still work. At the first and last step it gives a little and returns. With Reduce motion on nothing slides.
 */
export function StepSwipe({
  first,
  last,
  on_move,
  children,
}: {
  first: boolean;
  last: boolean;
  on_move: (by: -1 | 1) => void;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const sliding = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  // The running timers draw this screen again every second. The responder must stay the same one, or a swipe in progress
  // would be lost, so it reads what it needs from here.
  const latest = useRef({ first, last, on_move, width, reduced });
  useLayoutEffect(() => {
    latest.current = { first, last, on_move, width, reduced };
  });
  // eslint-disable-next-line react-hooks/refs -- read only while a finger moves, never while drawing
  const [responder] = useState(() => {
    const settle = () => x.set(latest.current.reduced ? 0 : withTiming(0, { duration: 180 }));
    return PanResponder.create({
      onMoveShouldSetPanResponder: (event, { dx, dy, numberActiveTouches }) =>
        is_swipe({ dx, dy, fingers: numberActiveTouches }, event.nativeEvent.pageX - dx, latest.current.width),
      // Once it is a swipe, the page doesn't start scrolling under it.
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx }) => {
        const now = latest.current;
        if (now.reduced) return;
        const stuck = dx < 0 ? now.last : now.first;
        x.set(stuck ? dx / 6 : dx / 2);
      },
      onPanResponderRelease: (_, gesture) => {
        const now = latest.current;
        const by = swipe_step(gesture);
        if (by && !(by > 0 ? now.last : now.first)) {
          now.on_move(by);
          if (!now.reduced) x.set(by * ENTER);
        }
        settle();
      },
      onPanResponderTerminate: settle,
    });
  });
  return (
    <Animated.View style={[{ flex: 1 }, sliding]} testID="cook-swipe" {...responder.panHandlers}>
      {children}
    </Animated.View>
  );
}
