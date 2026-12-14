// A soft wash behind a Log row that was just added, fading out over about two seconds, so the eye finds the new entry.
// Neutral (the raised surface), never the accent; with Reduce motion on it isn't drawn at all.
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useTheme } from "../ui/theme";

export function FreshWash() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(withDelay(500, withTiming(0, { duration: 1600 })));
  }, [opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  if (reduced) return null;
  return (
    <Animated.View
      pointerEvents="none"
      testID="log-fresh-wash"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: colors.raised, borderRadius: 14, borderWidth: 1, borderColor: colors.control },
        fade,
      ]}
    />
  );
}
