// The Log's "Today" card: calories and the goal bar (when calories are shown), then protein, fiber, fruit and veg and
// water in one compact row that wraps at large text, with a small "+ 1 glass" button. And "This week" at the bottom:
// the Monday-to-Sunday look-back in plain facts (no scores, grades or streaks), collapsed until opened.
import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { extras_parts, type ExtraTotals } from "../health/logFacts";
import { WATER_GLASS_FL_OZ } from "../health/rules";
import type { WaterDay } from "./portionLog";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";

/** One card for today: the calories (as `calories`, when shown) first, then the extras row. */
export function TodayCard({ calories, children }: { calories?: ReactNode; children: ReactNode }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.panel} testID="log-today">
      <Text style={type.heading} accessibilityRole="header">
        Today
      </Text>
      {calories}
      {children}
    </View>
  );
}

export function LogExtrasRow({
  totals,
  water,
  on_water,
  glass_fl_oz = WATER_GLASS_FL_OZ,
}: {
  totals: ExtraTotals;
  /** Today's water as logged; `glass_fl_oz` is only the size the next "+ 1 glass" adds. */
  water: WaterDay;
  on_water: () => void;
  glass_fl_oz?: number;
}) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const parts = extras_parts(totals, water.glasses, water.fl_oz);
  return (
    <View style={styles.extras} testID="log-extras">
      <View
        accessible
        accessibilityLabel={`Today: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}${totals.missing ? `. ${totals.missing} ${totals.missing === 1 ? "entry has" : "entries have"} no details` : ""}`}
        style={styles.parts}
      >
        {parts.map((p) => (
          <View key={p.key} style={styles.part}>
            <Text style={type.muted}>{p.label}</Text>
            <Text style={[type.body, { fontWeight: "600" }]}>{p.value}</Text>
          </View>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a glass of water"
        accessibilityHint={`Adds ${glass_fl_oz} fl oz to today. You can undo it.`}
        onPress={on_water}
        style={({ pressed }) => [styles.glass, { borderColor: colors.border }, pressed && { opacity: 0.8 }]}
      >
        <Text style={[type.body, { color: colors.accentInk, fontWeight: "600" }]}>+ 1 glass</Text>
      </Pressable>
    </View>
  );
}

export function WeekLookBack({ facts }: { facts: string[] }) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [open, set_open] = useState(false);
  if (!facts.length) return null;
  return (
    <View style={styles.panel} testID="week-look-back">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="This week, Monday to Sunday"
        accessibilityHint={open ? "Hides the week's summary" : "Shows the week's summary"}
        accessibilityState={{ expanded: open }}
        onPress={() => set_open(!open)}
        style={styles.toggle}
      >
        <Text style={[type.heading, { flex: 1, marginTop: 0 }]}>This week</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.muted} accessible={false} />
      </Pressable>
      {open &&
        facts.map((fact) => (
          <Text key={fact} style={type.body}>
            {fact}
          </Text>
        ))}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    panel: { backgroundColor: colors.surface, padding: 16, borderRadius: 16, gap: 8, marginVertical: 8 },
    extras: { gap: 8 },
    parts: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, rowGap: 8 },
    part: { minWidth: 72 },
    glass: {
      minHeight: 44,
      minWidth: 44,
      alignSelf: "flex-start",
      justifyContent: "center",
      paddingHorizontal: 14,
      borderWidth: 1,
      borderRadius: 22,
    },
    toggle: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  });
