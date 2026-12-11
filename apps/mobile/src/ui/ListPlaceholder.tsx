// While a list loads: soft shapes where the rows will be (a square for the photo, two lines of text), so the screen
// already has its layout instead of a lone spinner. A slow, gentle pulse; still with Reduce motion on. Screen readers
// hear one "Loading your…" and the shapes themselves are hidden from them.
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useThemedStyles, type Palette } from "./theme";

export function ListPlaceholder({ label, rows = 5, thumbnail = true }: { label: string; rows?: number; thumbnail?: boolean }) {
  const styles = useThemedStyles(create_styles);
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    opacity.set(withRepeat(withSequence(withTiming(0.55, { duration: 700 }), withTiming(1, { duration: 700 })), -1));
  }, [reduced, opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <View style={styles.box} accessible accessibilityRole="progressbar" accessibilityLabel={label} testID="list-placeholder">
      <Animated.View style={pulse} importantForAccessibility="no-hide-descendants">
        {Array.from({ length: rows }, (_, i) => (
          <View key={i} style={styles.row}>
            {thumbnail && <View style={styles.thumb} />}
            <View style={styles.lines}>
              <View style={[styles.line, { width: `${70 - (i % 3) * 12}%` }]} />
              <View style={[styles.line, styles.short]} />
            </View>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    box: { paddingHorizontal: 20, paddingTop: 16 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.raised },
    lines: { flex: 1, gap: 8 },
    line: { height: 14, borderRadius: 7, backgroundColor: colors.raised },
    short: { width: "40%", height: 12 },
  });
