// The Log's "Today" card: calories and the colored goal bar (when calories are shown), then the three main macros
// (Protein, Carbs, Fat) with their colored dots, and "Show all nutrition", which opens Sugar, Fiber, Saturated fat,
// Sodium, Fruit and veg and Water (with a small "+ 1 glass" button) in place. The weekly summary is always visible.
import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { main_parts, more_parts, NOT_KNOWN_MARK, type ChartDay, type ExtraPart, type ExtraTotals, type WeekStat } from "../health/logFacts";
import type { LegendItem, MacroKey } from "../health/macros";
import { WATER_GLASS_FL_OZ } from "../health/rules";
import type { WaterDay } from "./portionLog";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { useHealthSettings } from "../health/useHealth";
import { pressed_style } from "../ui/pressed";

/**
 * One card for today: a header row with "Today" and the ⓘ button (`info`), the calories (as `calories`, when shown),
 * then the macros and the rest.
 */
export function TodayCard({ calories, info, children }: { calories?: ReactNode; info?: ReactNode; children: ReactNode }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.panel} testID="log-today">
      <View style={styles.header} testID="log-today-header">
        <Text style={[type.heading, { flex: 1, marginTop: 0, marginBottom: 0 }]} accessibilityRole="header">
          Today
        </Text>
        {info}
      </View>
      {calories}
      {children}
    </View>
  );
}

/** The fixed color of a macro's bar section and dot (never the accent). */
export function macro_color(colors: Palette, key: MacroKey | "sugar"): string {
  return colors[`macro_${key}`];
}

/** A small colored dot. Decorative: its name and number are always written next to it. */
export function MacroDot({ color }: { color: string }) {
  const styles = useThemedStyles(create_styles);
  return <View style={[styles.dot, { backgroundColor: color }]} accessible={false} importantForAccessibility="no" />;
}

/**
 * The macros under the bar: a dot, then "Protein 34 g". When the bar is shown, its own summary already says these,
 * so screen readers skip the legend (`covered`); otherwise they hear it as one line.
 */
export function MacroLegend({ items, covered = false }: { items: readonly LegendItem[]; covered?: boolean }) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View
      testID="log-macros"
      style={styles.legend}
      accessible={!covered}
      accessibilityLabel={covered ? undefined : `Today: ${items.map((item) => `${item.label} ${item.spoken}`).join(", ")}`}
      importantForAccessibility={covered ? "no-hide-descendants" : "yes"}
      accessibilityElementsHidden={covered}
    >
      {items.map((item) => (
        // One column per color: its dot and name, the amount, then its share of today's calories.
        <View key={item.key} style={styles.legendItem} testID={`macro-${item.key}`}>
          <View style={styles.legendName}>
            <MacroDot color={macro_color(colors, item.key)} />
            <Text style={type.muted}>{item.label}</Text>
          </View>
          <Text style={[type.body, styles.number, item.value === NOT_KNOWN_MARK && { color: colors.muted }]}>{item.value}</Text>
          {item.share && (
            <Text style={[type.muted, styles.number]} testID={`share-${item.key}`}>
              {item.share}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

/** With calories hidden: the three main macros on their own, as the card's lead. */
export function MacroRow({ totals }: { totals: ExtraTotals }) {
  return (
    <MacroLegend
      items={main_parts(totals).map((part) => ({
        key: part.key.replace("_g", "") as MacroKey,
        label: part.label,
        value: part.value,
        spoken: part.spoken,
      }))}
    />
  );
}

/**
 * "Show all nutrition" (then "Hide nutrition"): Sugar, Fiber, Saturated fat, Sodium, Fruit and veg and
 * Water, with "+ 1 glass", in place under the macros. The same pattern as "See all nutrition facts" on recipes.
 */
export function AllNutrition({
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
  const [open, set_open] = useState(false);
  const { show_calories } = useHealthSettings();
  const parts = more_parts(totals, water.glasses, water.fl_oz);
  const spoken = (p: ExtraPart) => `${p.label} ${p.spoken}`;
  return (
    <View style={styles.extras}>
      <Pressable
        testID="log-nutrition-toggle"
        accessibilityRole="button"
        accessibilityLabel={open ? "Hide nutrition" : "Show all nutrition"}
        accessibilityHint={
          open ? "Hides the other nutrients and water" : "Shows sugar, fiber, saturated fat, sodium, fruit and veg, and water for today"
        }
        accessibilityState={{ expanded: open }}
        onPress={() => set_open(!open)}
        style={({ pressed }) => [styles.disclosure, pressed_style(pressed)]}
      >
        <Text style={[type.body, { flex: 1, fontWeight: "600" }]}>{open ? "Hide nutrition" : "Show all nutrition"}</Text>
        {/* Turned, not animated, so it's the same with Reduce motion on. */}
        <Ionicons
          testID="log-nutrition-chevron"
          name="chevron-down"
          size={20}
          color={colors.muted}
          accessible={false}
          style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}
        />
      </Pressable>
      {open && (
        <View testID="log-extras" style={styles.list}>
          <View
            accessible
            accessibilityLabel={`Today: ${parts.map(spoken).join(", ")}${totals.missing ? `. ${totals.missing} ${totals.missing === 1 ? "entry has" : "entries have"} no details` : ""}`}
            style={styles.rows}
          >
            {parts.map((p) => (
              <View key={p.key} style={styles.row} testID={`nutrient-${p.key}`}>
                <View style={styles.nutrientName}>
                  <View
                    testID={`nutrient-dot-${p.key}`}
                    style={[styles.dot, { backgroundColor: nutrient_color(colors, p.key) }]}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <Text style={[type.body, styles.rowLabel]}>{p.label}</Text>
                </View>
                <Text style={[type.body, styles.number, p.value === NOT_KNOWN_MARK && { color: colors.muted }]}>{p.value}</Text>
              </View>
            ))}
          </View>
          {show_calories && <Text style={type.muted}>Daily amounts · these aren’t extra sections of the calorie ring.</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a glass of water"
            accessibilityHint={`Adds ${glass_fl_oz} fl oz to today. You can undo it.`}
            onPress={on_water}
            style={({ pressed }) => [styles.glass, { borderColor: colors.border }, pressed_style(pressed)]}
          >
            <Text style={[type.body, { fontWeight: "600" }]}>+ 1 glass</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Daily amounts beyond the calorie mix: fiber/sugar are part of carbs; saturated fat is part of fat.
 * Water, sodium and produce are not separate calorie sources, so never add arcs for these markers. */
export function nutrient_color(colors: Palette, key: string): string {
  switch (key) {
    case "sugar_g":
      return colors.macro_sugar;
    case "fiber_g":
      return colors.macro_carbs;
    case "saturated_fat_g":
      return colors.macro_fat;
    case "sodium_mg":
      return colors.macro_other;
    case "fruit_veg_servings":
      return colors.macro_alcohol;
    default:
      return colors.macro_protein;
  }
}

const CHART_HEIGHT = 112;

/**
 * The week's bars, Monday to Sunday: calories a day (or protein with calories hidden), the daily goal as a thin line and
 * today's bar in the text color. Each day is read as its own line ("Monday, 1,850 calories, under goal"), so screen
 * readers get the chart as a table. Days with nothing logged have no bar.
 */
export function WeekChart({
  days,
  metric,
  goal,
  on_target,
  partial_note = null,
}: {
  days: readonly ChartDay[];
  metric: "calories" | "protein";
  goal: number | null;
  on_target: string | null;
  /** Says that paler bars are minimums, when some are. */
  partial_note?: string | null;
}) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const line = metric === "calories" ? goal : null;
  const top = Math.max(1, ...days.map((d) => d.value ?? 0), line ? line * 1.1 : 0);
  const at = (value: number) => Math.round((value / top) * CHART_HEIGHT);
  const unit = metric === "calories" ? "Calories a day" : "Protein a day (g)";
  return (
    <View style={{ gap: 8 }} testID="week-chart">
      <Text style={type.muted}>{line ? `${unit} · line: your goal, ${line.toLocaleString("en-US")}` : unit}</Text>
      <View style={styles.chart}>
        {line ? (
          <View
            testID="week-chart-goal"
            accessible={false}
            importantForAccessibility="no"
            style={[styles.goalLine, { bottom: at(line) + 20, backgroundColor: colors.muted }]}
          />
        ) : null}
        {days.map((day) => (
          <View key={day.day} style={styles.column} accessible accessibilityLabel={day.spoken} testID={`week-bar-${day.day}`}>
            <View style={styles.barSpace}>
              {day.value !== null && (
                <View
                  testID={day.today ? "week-bar-today" : undefined}
                  style={[styles.bar, { height: Math.max(4, at(day.value)), backgroundColor: day.today ? colors.text : colors.control }]}
                />
              )}
            </View>
            <Text
              style={[type.muted, styles.dayLetter, day.today && { color: colors.text, fontWeight: "700" }]}
              maxFontSizeMultiplier={1.3}
            >
              {day.short}
            </Text>
          </View>
        ))}
      </View>
      {on_target && (
        <Text style={type.body} testID="week-on-target">
          {on_target}
        </Text>
      )}
      {partial_note && (
        <Text style={type.muted} testID="week-partial-note">
          {partial_note}
        </Text>
      )}
    </View>
  );
}

/**
 * Passive weekly analysis at the bottom of the Log: daily bars and averages over logged days.
 */
export function WeekLookBack({
  week,
  chart,
}: {
  week: { headline: string | null; stats: WeekStat[] };
  chart?: {
    metric: "calories" | "protein";
    days: ChartDay[];
    on_target: string | null;
    partial_note?: string | null;
    goal?: number | null;
  };
}) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={styles.panel} testID="week-look-back">
      <Text accessibilityRole="header" style={[type.heading, { marginTop: 0 }]}>
        Weekly summary
      </Text>
      <Text style={type.muted}>Monday to Sunday · based on logged days. Unlogged days aren’t counted as zero.</Text>
      {week.headline ? (
        <>
          {chart && (
            <WeekChart
              days={chart.days}
              metric={chart.metric}
              goal={chart.goal ?? null}
              on_target={chart.on_target}
              partial_note={chart.partial_note}
            />
          )}
          <Text style={type.body}>{week.headline}</Text>
          {/* A tile a stat: the number large, what it counts under it; each read as its one sentence. */}
          <View style={styles.grid} testID="week-stats">
            {week.stats.map((stat) => (
              <View key={stat.key} style={styles.tile} accessible accessibilityLabel={stat.spoken} testID={`week-stat-${stat.key}`}>
                <Text style={[type.heading, styles.number, styles.tileValue]}>{stat.value}</Text>
                <Text style={type.muted}>{stat.label}</Text>
                {!!stat.note && <Text style={[type.muted, styles.tileNote]}>{stat.note}</Text>}
              </View>
            ))}
          </View>
        </>
      ) : (
        <Text style={type.body}>Nothing logged this week yet.</Text>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    panel: { backgroundColor: colors.surface, padding: 16, borderRadius: 16, gap: 8, marginVertical: 8 },
    extras: { gap: 4 },
    // Equal columns (three to a row), wrapping onto a new row at large text sizes rather than squeezing.
    legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 12, marginTop: 8 },
    legendItem: { flexGrow: 1, flexBasis: "28%", minWidth: 88, gap: 2 },
    legendName: { flexDirection: "row", alignItems: "center", gap: 8 },
    dot: { width: 10, height: 10, borderRadius: 5, flexShrink: 0 },
    number: { fontWeight: "600", fontVariant: ["tabular-nums"] },
    list: { gap: 8, paddingTop: 4 },
    rows: { gap: 8 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    tile: { flexGrow: 1, flexBasis: "45%", backgroundColor: colors.raised, borderRadius: 12, padding: 12, gap: 2 },
    tileValue: { marginTop: 0, marginBottom: 0 },
    tileNote: { fontSize: 14 },
    row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, minHeight: 28 },
    nutrientName: { flexDirection: "row", alignItems: "center", gap: 8, flexGrow: 1, flexShrink: 1, flexBasis: 140 },
    rowLabel: { flexShrink: 1 },
    header: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
    // The card's last row: a hairline above it, the label on the left and a chevron on the right.
    disclosure: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 48,
      marginTop: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    glass: {
      minHeight: 44,
      minWidth: 44,
      alignSelf: "flex-start",
      justifyContent: "center",
      paddingHorizontal: 16,
      borderWidth: 1,
      borderRadius: 22,
    },
    chart: { flexDirection: "row", alignItems: "flex-end", gap: 8, height: CHART_HEIGHT + 20 },
    column: { flex: 1, alignItems: "center", justifyContent: "flex-end", minHeight: 44 },
    barSpace: { height: CHART_HEIGHT, width: "100%", justifyContent: "flex-end", alignItems: "center" },
    bar: { width: "70%", maxWidth: 28, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
    dayLetter: { height: 20, lineHeight: 20, fontSize: 12 },
    goalLine: { position: "absolute", left: 0, right: 0, height: 2, zIndex: 1 },
  });
