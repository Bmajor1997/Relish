// The Log's Today card, laid out as one piece: the ring and today's numbers ("1,093 of 2,000 cal", "907 left"), which
// open the goal editor when tapped; Protein, Carbs and Fat as thin bars (always there, even at 0 g); water as its own
// row with a round + button; and a quiet "Details" link that opens the rest (sugar, fiber, saturated fat, sodium, fruit
// and vegetables) in a sheet. No ⓘ button and no separate "Edit goal" or "Show all nutrition" rows.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { NUTRITION_DISCLAIMER } from "../health/copy";
import { more_parts, NOT_KNOWN_MARK, tracked_goal, type CalorieGoals, type ExtraTotals } from "../health/logFacts";
import { goal_percent, type BarSection, type LegendItem, type MacroKey } from "../health/macros";
import { WATER_GLASS_FL_OZ } from "../health/rules";
import { focus_on } from "../ui/a11yFocus";
import { highlight_colors, TintedIcon, WaterGlassIcon } from "../ui/icons";
import { pressed_style } from "../ui/pressed";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { calorie_summary, today_calorie_lines } from "./calories";
import { MissingCalorieAction } from "./CalorieLogControls";
import { GoalEditor } from "./GoalEditor";
import { macro_color, nutrient_color } from "./LogExtras";
import { LogSheet } from "./LogSheet";
import { MacroRing } from "./MacroRing";
import type { LogEntry, WaterDay } from "./portionLog";

export type MacroBar = { key: MacroKey; label: string; value: string; spoken: string; fraction: number; share?: string };

/**
 * One bar per macro. With calories shown, each bar's fill is that macro's share of today's calories (the same split as
 * the ring); with calories hidden, grams against the largest of the three. Protein, Carbs and Fat are always there (0 g
 * with nothing logged, "—" when entries don't know it); Alcohol and Other only when they have calories.
 */
export function macro_bars(legend: readonly LegendItem[], sections: readonly BarSection[], show_calories: boolean): MacroBar[] {
  const total = sections.reduce((sum, s) => sum + s.calories, 0);
  const grams = (item: LegendItem) => Number.parseFloat(item.value.replace(/[^\d.]/g, "")) || 0;
  const top = Math.max(1, ...legend.filter((i) => ["protein", "carbs", "fat"].includes(i.key)).map(grams));
  // With calories hidden, Alcohol and Other (which are calorie amounts) aren't shown at all.
  return legend
    .filter((item) => show_calories || ["protein", "carbs", "fat"].includes(item.key))
    .map((item) => {
      const calories = sections.find((s) => s.key === item.key)?.calories ?? 0;
      const fraction = show_calories ? (total > 0 ? calories / total : 0) : grams(item) / top;
      return { ...item, fraction: Math.max(0, Math.min(1, fraction)) };
    });
}

/** One width for every bar's label, as wide as "Protein" at this text size, so the bars start at the same place. */
export const bar_label_width = (font_scale: number | undefined): number => Math.max(64, Math.ceil(54 * (font_scale ?? 1)));

export function TodaySummary({
  entries,
  goals,
  on_goals,
  on_missing,
  show_calories,
  sections,
  summary,
  bars,
  totals,
  water,
  glass_fl_oz = WATER_GLASS_FL_OZ,
  on_water,
  about,
}: {
  entries: LogEntry[];
  goals: CalorieGoals | undefined;
  on_goals: (goals: CalorieGoals) => Promise<void>;
  on_missing: () => void;
  show_calories: boolean;
  sections: readonly BarSection[];
  /** What a screen reader hears for the ring. */
  summary: string;
  bars: readonly MacroBar[];
  totals: ExtraTotals;
  water: WaterDay;
  glass_fl_oz?: number;
  /** One glass more, or one less. */
  on_water: (change: 1 | -1) => void;
  /** The Log's privacy note, at the bottom of Details (it used to sit behind the card's ⓘ). */
  about: string;
}) {
  const { colors, type } = useTheme();
  const highlight = highlight_colors(colors.surface);
  const styles = useThemedStyles(create_styles);
  const label_width = bar_label_width(useWindowDimensions().fontScale);
  const [editing, set_editing] = useState(false);
  const [details, set_details] = useState(false);
  const add_water = useRef<ComponentRef<typeof Pressable>>(null);
  const { total, missing } = calorie_summary(entries);
  const goal = tracked_goal(goals);
  const covered = show_calories && goal != null && entries.length > 0;
  // Unknown or pending calories never show as 0 cal, and a total missing some entries says partial.
  const { known, headline, detail } = today_calorie_lines(entries, goal);
  const all_parts = more_parts(totals, water.glasses, water.fl_oz);
  const rest = all_parts.filter((p) => p.key !== "water");
  // "2 glasses (16 fl oz)": each glass keeps the size it was logged at.
  const water_part = all_parts.find((p) => p.key === "water");

  return (
    <View style={styles.card} testID="log-today">
      <Text style={[type.heading, styles.heading]} accessibilityRole="header">
        Today
      </Text>
      {show_calories &&
        (editing && goals ? (
          <GoalEditor goals={goals} on_save={on_goals} on_saved={() => set_editing(false)} on_cancel={() => set_editing(false)} />
        ) : (
          // The lead: the ring (a progress bar for screen readers) and the numbers beside it. Tapping either opens the
          // goal editor; the numbers are the "Edit daily goal" button.
          <View style={styles.lead} testID="log-today-lead-row">
            <Pressable accessible={false} disabled={goals === undefined} onPress={() => set_editing(true)}>
              <View
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel="Daily calorie goal"
                accessibilityValue={goal != null ? { min: 0, max: goal, now: Math.min(goal, total), text: summary } : { text: summary }}
                testID="calorie-bar"
              >
                <MacroRing
                  sections={
                    sections.length
                      ? sections
                      : [{ key: "other", label: "Calories", calories: total, width: goal ? Math.min(1, total / goal) : 0 }]
                  }
                >
                  <Text style={[type.title, styles.ringNumber]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>
                    {known ? (goal != null ? goal_percent(total, goal) : total.toLocaleString("en-US")) : NOT_KNOWN_MARK}
                  </Text>
                  <Text style={[type.muted, styles.ringCaption]} maxFontSizeMultiplier={1.3}>
                    {goal != null ? "of goal" : "cal"}
                  </Text>
                </MacroRing>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={goal != null ? "Edit daily goal" : "Set a daily goal"}
              accessibilityHint={`${headline}. ${detail}`}
              disabled={goals === undefined}
              onPress={() => set_editing(true)}
              style={({ pressed }) => [styles.numbers, pressed_style(pressed)]}
              testID="log-today-lead"
            >
              <Text style={[type.title, styles.headline]} accessibilityLiveRegion="polite" testID="calorie-headline">
                {headline}
              </Text>
              <Text style={type.muted} testID="calorie-remainder">
                {detail}
              </Text>
              <View style={styles.editHint}>
                <Ionicons name="create-outline" size={16} color={colors.muted} accessible={false} />
                <Text style={type.muted}>{goal != null ? "Edit goal" : "Set goal"}</Text>
              </View>
            </Pressable>
          </View>
        ))}
      {show_calories && missing > 0 && <MissingCalorieAction count={missing} on_press={on_missing} />}

      {/* Protein, Carbs and Fat always; Alcohol and Other when they have calories. */}
      <View
        style={styles.bars}
        testID="log-macros"
        // With the ring shown, its summary already says these amounts, so screen readers skip the bars.
        accessible={!covered}
        importantForAccessibility={covered ? "no-hide-descendants" : "yes"}
        accessibilityElementsHidden={covered}
        accessibilityLabel={
          covered
            ? undefined
            : `Today: ${bars.map((b) => `${b.label} ${b.spoken}${show_calories && b.share ? `, ${b.share} of calories` : ""}`).join(", ")}`
        }
      >
        {bars.map((bar) => (
          <View key={bar.key} style={styles.barRow} testID={`macro-${bar.key}`}>
            <Text style={[type.muted, { minWidth: label_width }]} numberOfLines={1}>
              {bar.label}
            </Text>
            <View style={styles.track}>
              <View
                testID={`macro-fill-${bar.key}`}
                style={[styles.fill, { width: `${Math.round(bar.fraction * 100)}%`, backgroundColor: macro_color(colors, bar.key) }]}
              />
            </View>
            <Text style={[type.body, styles.barValue, bar.value === NOT_KNOWN_MARK && { color: colors.muted }]}>{bar.value}</Text>
            {show_calories && bar.share && (
              <Text style={[type.muted, styles.share]} testID={`share-${bar.key}`}>
                {bar.share}
              </Text>
            )}
          </View>
        ))}
      </View>

      {/* Water: today's glasses, a round + button, and a − once there is a glass to take back. */}
      <View style={styles.water} testID="log-water">
        <TintedIcon icon={WaterGlassIcon} color={highlight.water} testID="log-water-icon" />
        <Text style={[type.body, { flex: 1 }]} accessibilityLabel={`Water today: ${water_part?.spoken ?? `${water.glasses} glasses`}`}>
          {`Water ${water_part?.value ?? `${water.glasses} glasses`}`}
        </Text>
        {water.glasses > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove a glass of water"
            accessibilityHint="Takes today's last glass back out"
            onPress={() => {
              // This button goes away with the last glass: a screen reader moves to + instead of the top of the page.
              if (water.glasses === 1) focus_on(add_water.current);
              on_water(-1);
            }}
            hitSlop={4}
            style={({ pressed }) => [styles.plus, pressed_style(pressed)]}
          >
            <Ionicons name="remove" size={22} color={colors.text} accessible={false} />
          </Pressable>
        )}
        <Pressable
          ref={add_water}
          accessibilityRole="button"
          accessibilityLabel="Add a glass of water"
          accessibilityHint={`Adds ${glass_fl_oz} fl oz to today`}
          onPress={() => on_water(1)}
          hitSlop={4}
          style={({ pressed }) => [styles.plus, pressed_style(pressed)]}
        >
          <Ionicons name="add" size={22} color={colors.text} accessible={false} />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nutrition details"
        accessibilityHint="Opens sugar, fiber, saturated fat, sodium, fruit and vegetables for today"
        onPress={() => set_details(true)}
        style={({ pressed }) => [styles.details, pressed_style(pressed)]}
        testID="log-nutrition-toggle"
      >
        <Text style={[type.body, { fontWeight: "600" }]}>Details</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} accessible={false} />
      </Pressable>

      {details && (
        <LogSheet title="Today's nutrition" busy={false} close={() => set_details(false)} footer={null}>
          <View testID="log-extras" style={{ gap: 12 }}>
            {rest.map((p) => (
              <View
                key={p.key}
                style={styles.detailRow}
                testID={`nutrient-${p.key}`}
                accessible
                accessibilityLabel={`${p.label} ${p.spoken}`}
              >
                <View
                  testID={`nutrient-dot-${p.key}`}
                  style={[styles.dot, { backgroundColor: nutrient_color(colors, p.key) }]}
                  accessible={false}
                  importantForAccessibility="no"
                />
                <Text style={[type.body, { flex: 1 }]}>{p.label}</Text>
                <Text style={[type.body, styles.barValue, p.value === NOT_KNOWN_MARK && { color: colors.muted }]}>{p.value}</Text>
              </View>
            ))}
            {totals.missing > 0 && (
              <Text
                style={type.muted}
              >{`${totals.missing} ${totals.missing === 1 ? "entry doesn't" : "entries don't"} say how much, so these may be higher.`}</Text>
            )}
            <Text style={type.muted}>{NUTRITION_DISCLAIMER}</Text>
            <Text style={type.muted}>{about}</Text>
          </View>
        </LogSheet>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: colors.surface, padding: 16, borderRadius: 20, gap: 16, marginVertical: 8 },
    heading: { marginTop: 0, marginBottom: 0 },
    lead: { flexDirection: "row", alignItems: "center", gap: 16, flexWrap: "wrap" },
    numbers: { flex: 1, minWidth: 140, gap: 4 },
    headline: { fontVariant: ["tabular-nums"] },
    editHint: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
    ringNumber: { fontVariant: ["tabular-nums"], textAlign: "center" },
    ringCaption: { textAlign: "center", fontSize: 12, lineHeight: 16 },
    bars: { gap: 12 },
    barRow: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
    track: { flex: 1, minWidth: 96, height: 8, borderRadius: 4, backgroundColor: colors.raised, overflow: "hidden" },
    fill: { height: 8, borderRadius: 4 },
    barValue: { fontWeight: "600", fontVariant: ["tabular-nums"], minWidth: 56, textAlign: "right" },
    share: { fontVariant: ["tabular-nums"], minWidth: 40, textAlign: "right" },
    water: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    plus: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    details: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
    detailRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 32 },
    dot: { width: 10, height: 10, borderRadius: 5 },
  });
