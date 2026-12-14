// The Weekly Wrap's week chart: a bar a day, stacked in the same macro colors as the Log's ring (protein, carbs, fat,
// alcohol, other), with rounded tops. Bars grow in one after another (instantly with Reduce motion on). The goal is a
// dashed line with a small label, the highest fully known day gets a soft glow, and a day with nothing logged shows a
// faint dotted outline instead of an empty gap. Tapping a bar says that day's numbers under the chart.
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Line } from "react-native-svg";
import type { WrapDay } from "../../health/weeklyWrap";
import { MACRO_KEYS, MACRO_LABELS, type MacroKey } from "../../health/macros";
import { DARK_COLORS } from "../../ui/palette";
import { fonts } from "../../ui/theme";

export const BARS_HEIGHT = 168;
/** The Wrap's slides are dark and colorful in both themes, so the bars use the dark theme's macro colors. */
export const WRAP_MACRO_COLORS: Record<MacroKey, string> = {
  protein: DARK_COLORS.macro_protein,
  carbs: DARK_COLORS.macro_carbs,
  fat: DARK_COLORS.macro_fat,
  alcohol: DARK_COLORS.macro_alcohol,
  other: DARK_COLORS.macro_other,
};

/** The day the glow goes to: the most calories among days whose calories are fully known (none: no glow). */
export function glow_day(days: readonly WrapDay[]): string | null {
  const complete = days.filter((d) => d.calories !== null && !d.partial && d.calories > 0);
  return complete.length ? complete.reduce((a, b) => ((b.calories ?? 0) > (a.calories ?? 0) ? b : a)).day : null;
}

function Bar({
  day,
  top,
  index,
  glowing,
  selected,
  on_press,
}: {
  day: WrapDay;
  top: number;
  index: number;
  glowing: boolean;
  selected: boolean;
  on_press: () => void;
}) {
  const reduced = useReducedMotion();
  const target = day.calories ? Math.max(6, (day.calories / top) * BARS_HEIGHT) : 0;
  const height = useSharedValue(reduced ? target : 0);
  useEffect(() => {
    height.set(reduced ? target : withDelay(120 + index * 70, withTiming(target, { duration: 520 })));
  }, [height, index, reduced, target]);
  const grow = useAnimatedStyle(() => ({ height: height.get() }));
  const total = MACRO_KEYS.reduce((sum, key) => sum + day.sections[key], 0);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={day.spoken}
      accessibilityState={{ selected }}
      onPress={on_press}
      testID={`wrap-bar-${day.day}`}
      style={styles.column}
    >
      <View style={styles.space}>
        {!day.logged ? (
          <View testID={`wrap-bar-empty-${day.day}`} style={styles.empty} />
        ) : (
          <Animated.View
            testID={glowing ? "wrap-bar-glow" : undefined}
            style={[styles.bar, glowing && styles.glow, selected && styles.selected, { opacity: day.partial ? 0.72 : 1 }, grow]}
          >
            {/* Top to bottom: other, alcohol, fat, carbs, protein (protein sits on the baseline, like the ring starts). */}
            {[...MACRO_KEYS]
              .reverse()
              .filter((key) => day.sections[key] > 0.5)
              .map((key) => (
                <View
                  key={key}
                  testID={`wrap-seg-${day.day}-${key}`}
                  style={{ flex: total ? day.sections[key] / total : 0, backgroundColor: WRAP_MACRO_COLORS[key] }}
                />
              ))}
          </Animated.View>
        )}
      </View>
      <Text style={[styles.letter, selected && styles.letterOn]} maxFontSizeMultiplier={1.3}>
        {day.short}
      </Text>
    </Pressable>
  );
}

export function WrapBars({ days, goal }: { days: readonly WrapDay[]; goal: number | null }) {
  const [chosen, set_chosen] = useState<string | null>(null);
  const top = Math.max(1, ...days.map((d) => d.calories ?? 0), goal ? goal * 1.1 : 0);
  const goal_y = goal ? BARS_HEIGHT - (goal / top) * BARS_HEIGHT : null;
  const glow = glow_day(days);
  const picked = days.find((d) => d.day === chosen) ?? null;
  const used = MACRO_KEYS.filter((key) => days.some((d) => d.sections[key] > 0.5));
  return (
    <View style={{ gap: 12 }} testID="wrap-bars">
      <View style={{ height: BARS_HEIGHT + 24 }}>
        {goal_y !== null && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height: BARS_HEIGHT }]} testID="wrap-goal-line">
            <Svg width="100%" height={BARS_HEIGHT}>
              <Line x1="0" x2="100%" y1={goal_y} y2={goal_y} stroke="rgba(255,255,255,0.7)" strokeWidth={1.5} strokeDasharray="5 5" />
            </Svg>
            <Text style={[styles.goalLabel, { top: Math.max(0, goal_y - 20) }]}>{`Goal ${goal!.toLocaleString("en-US")}`}</Text>
          </View>
        )}
        <View style={styles.row}>
          {days.map((day, index) => (
            <Bar
              key={day.day}
              day={day}
              top={top}
              index={index}
              glowing={day.day === glow}
              selected={day.day === chosen}
              on_press={() => set_chosen(day.day === chosen ? null : day.day)}
            />
          ))}
        </View>
      </View>
      <Text style={styles.detail} accessibilityLiveRegion="polite" testID="wrap-bar-detail">
        {picked ? picked.spoken : "Tap a day for its numbers."}
      </Text>
      {used.length > 0 && (
        <View style={styles.legend} accessible accessibilityLabel={`Colors: ${used.map((k) => MACRO_LABELS[k]).join(", ")}`}>
          {used.map((key) => (
            <View key={key} style={styles.key}>
              <View style={[styles.dot, { backgroundColor: WRAP_MACRO_COLORS[key] }]} />
              <Text style={styles.keyText}>{MACRO_LABELS[key]}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", height: BARS_HEIGHT + 24, gap: 8 },
  column: { flex: 1, alignItems: "center", gap: 8, minHeight: 44 },
  space: { height: BARS_HEIGHT, width: "100%", justifyContent: "flex-end", alignItems: "center" },
  bar: {
    width: "78%",
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    overflow: "hidden",
  },
  glow: {
    shadowColor: "#FFFFFF",
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.85)",
  },
  selected: { borderWidth: 2, borderColor: "#FFFFFF" },
  empty: {
    width: "78%",
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: "dotted",
    borderColor: "rgba(255,255,255,0.45)",
  },
  letter: { color: "rgba(255,255,255,0.75)", fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  letterOn: { color: "#FFFFFF" },
  goalLabel: { position: "absolute", right: 0, color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  detail: { color: "#FFFFFF", fontSize: 16, minHeight: 22, fontFamily: fonts.displayMedium },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8 },
  key: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  keyText: { color: "rgba(255,255,255,0.85)", fontSize: 14 },
});
