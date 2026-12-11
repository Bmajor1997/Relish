// A quick cross-fade when what's shown changes (a recipe version switch), so the swap reads as one move instead of a
// jump. Still with Reduce motion on: the new content simply appears.
import { type ReactNode, useEffect, useRef } from "react";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

export const FADE_MS = 180;

export function FadeOnChange({ change_key, children }: { change_key: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) return;
    opacity.set(0.15);
    opacity.set(withTiming(1, { duration: FADE_MS }));
  }, [change_key, reduced, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
