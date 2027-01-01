import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, {
  cancelAnimation,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { segment_edges, segment_move } from "./segmentedMotion";
import { useTheme } from "./theme";

export type SegmentItem = { key: string; label: string; accessibility_label: string; icon?: keyof typeof Ionicons.glyphMap };
type Props = {
  items: readonly SegmentItem[];
  selected_key: string | null;
  onSelect: (key: string) => void;
  role?: "tabs" | "buttons";
  accessibility_label?: string;
  /** A small two-option control that sits at the end of a line (Food / Drink beside "What did you have?"). */
  compact?: boolean;
};
/** One pair of UI-thread edges makes the highlight stretch, including across nonadjacent tabs. */
export function SegmentedTabs({ items, selected_key, onSelect, role = "tabs", accessibility_label, compact = false }: Props) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [width, set_width] = useState(0);
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const opacity = useSharedValue(0);
  const previous = useRef<{ key: string | null; width: number; count: number } | null>(null);
  const signature = items.map((item) => item.key).join("|");
  useEffect(() => {
    const index = signature.split("|").indexOf(selected_key ?? "");
    const before = previous.current;
    previous.current = { key: selected_key, width, count: items.length };
    cancelAnimation(left);
    cancelAnimation(right);
    cancelAnimation(opacity);
    if (!width || index < 0 || !items.length) {
      opacity.value = 0;
      return;
    }
    const target = segment_edges(width, items.length, index);
    if (!before?.width || before.width !== width || before.count !== items.length) {
      left.value = target.left;
      right.value = target.right;
      opacity.value = 1;
      return;
    }
    const from = signature.split("|").indexOf(before.key ?? "");
    const motion = segment_move(from < 0 ? null : from, index, reduced);
    if (reduced) {
      left.value = target.left;
      right.value = target.right;
      opacity.value = 0.6;
      opacity.value = withTiming(1, { duration: 90, reduceMotion: ReduceMotion.Never });
      return;
    }
    if (from < 0) {
      left.value = (target.left + target.right) / 2;
      right.value = left.value;
    }
    opacity.value = 1;
    const left_duration = motion.leading === "right" ? motion.trailing_duration : motion.leading_duration;
    const right_duration = motion.leading === "left" ? motion.trailing_duration : motion.leading_duration;
    left.value = withDelay(motion.left_delay, withSpring(target.left, { duration: left_duration, dampingRatio: 0.82 }));
    right.value = withDelay(motion.right_delay, withSpring(target.right, { duration: right_duration, dampingRatio: 0.82 }));
  }, [signature, selected_key, width, items.length, reduced, left, right, opacity]);
  const pill_style = useAnimatedStyle(() => {
    const item_width = width / Math.max(1, items.length);
    const deformation = item_width ? Math.min(1, Math.abs(right.value - left.value - item_width) / item_width) : 0;
    return {
      left: left.value,
      width: Math.max(0, right.value - left.value),
      opacity: opacity.value,
      borderRadius: 20 - deformation * 6,
      transform: [{ scaleY: 1 - deformation * 0.08 }],
    };
  });
  return (
    <View
      accessibilityRole={role === "tabs" ? "tablist" : undefined}
      accessibilityLabel={accessibility_label}
      testID="segmented-tabs"
      style={[
        { padding: 4, borderRadius: 20, backgroundColor: colors.surface, overflow: "hidden" },
        compact && { padding: 2, minWidth: 136, alignSelf: "flex-end" },
      ]}
    >
      <View onLayout={(event) => set_width(event.nativeEvent.layout.width)} style={{ flexDirection: "row" }}>
        <Animated.View
          testID="segment-highlight"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[{ position: "absolute", top: 0, bottom: 0, backgroundColor: colors.accent }, pill_style]}
        />
        {items.map((item, index) => (
          <Pressable
            key={item.key}
            accessibilityRole={role === "tabs" ? "tab" : "button"}
            accessibilityState={role === "tabs" ? { selected: selected_key === item.key } : undefined}
            accessibilityLabel={
              role === "tabs" ? `${item.accessibility_label}, tab, ${index + 1} of ${items.length}` : item.accessibility_label
            }
            onPress={() => onSelect(item.key)}
            style={{
              flex: 1,
              minHeight: 44,
              paddingHorizontal: compact ? 12 : 2,
              paddingVertical: compact ? 8 : 10,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SegmentLabel
              item={item}
              index={index}
              count={items.length}
              width={width}
              left={left}
              right={right}
              opacity={opacity}
              selected={selected_key === item.key}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}
function SegmentLabel({
  item,
  index,
  count,
  width,
  left,
  right,
  opacity,
  selected,
}: {
  item: SegmentItem;
  index: number;
  count: number;
  width: number;
  left: SharedValue<number>;
  right: SharedValue<number>;
  opacity: SharedValue<number>;
  selected: boolean;
}) {
  const { colors } = useTheme();
  const color_style = useAnimatedStyle(() => {
    const start = (width * index) / count;
    const end = (width * (index + 1)) / count;
    const coverage = width
      ? Math.max(0, Math.min(1, (Math.min(end, right.value) - Math.max(start, left.value)) / (end - start))) * opacity.value
      : 0;
    return { color: interpolateColor(coverage, [0, 1], [colors.text, colors.accentText]) };
  });
  return (
    <>
      {!!item.icon && <Ionicons name={item.icon} size={16} color={colors.text} accessible={false} />}
      <Animated.Text
        // One word is never split ("Pantr / y"): it gets one line. Two words may take two.
        numberOfLines={item.label.includes(" ") ? 2 : 1}
        maxFontSizeMultiplier={1.3}
        adjustsFontSizeToFit
        // Low enough that "Shopping" fits a fifth of a 360-point phone with large text.
        minimumFontScale={0.7}
        style={[{ fontSize: 13, lineHeight: 18, fontWeight: selected ? "700" : "600", textAlign: "center" }, color_style]}
      >
        {item.label}
      </Animated.Text>
    </>
  );
}
