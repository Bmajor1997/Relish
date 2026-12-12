import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { calorie_summary } from "./calories";
import { LogTextAction } from "./LogControls";
import { type LogEntry } from "./portionLog";
import { tracked_goal, weekly_progress_summary, weekly_progress_text, type CalorieGoals } from "../health/logFacts";
import { GoalEditor } from "./GoalEditor";
import type { BarSection } from "../health/macros";

export function calorie_total(entries: LogEntry[]) {
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  const pending = entries.filter((entry) => entry.manual && entry.pending).length;
  const amount = `${total.toLocaleString()} calories`;
  if (entries.length > 0 && missing === entries.length) return pending ? "Calories pending" : "Calories unknown";
  const label = at_least ? `At least ${amount}` : estimated ? `About ${amount}` : amount;
  return missing > 0 ? `${label} logged · partial${pending ? " + pending" : ""}` : label;
}

/** A thin bar toward this week's goal, with its text, for when the weekly goal is tracked. */
export function WeeklyProgress({
  total,
  goal,
  estimated,
  partial,
}: {
  total: number;
  goal: number;
  estimated?: boolean;
  partial?: boolean;
}) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <View style={{ gap: 8 }} testID="weekly-progress">
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Weekly calorie goal"
        accessibilityValue={{
          min: 0,
          max: goal,
          now: Math.min(goal, total),
          text: weekly_progress_summary(total, goal, { estimated, partial }),
        }}
        style={styles.thinTrack}
      >
        <View style={[styles.thinFill, { width: `${Math.min(100, (total / goal) * 100)}%`, backgroundColor: colors.accentInk }]} />
      </View>
      <Text style={type.muted} importantForAccessibility="no" accessibilityElementsHidden>
        {weekly_progress_text(total, goal, { estimated, partial })}
      </Text>
    </View>
  );
}

export function DailyCalories({
  entries,
  goals,
  on_goals,
  on_missing,
  bare = false,
  sections,
  summary,
  week,
  actions,
  children,
}: {
  entries: LogEntry[];
  /** Inside the Log's Today card, which draws the card and the "Today" heading. */
  bare?: boolean;
  /** Both goals and which one is tracked; undefined while loading. */
  goals: CalorieGoals | undefined;
  on_goals: (goals: CalorieGoals) => Promise<void>;
  on_missing: () => void;
  /** The bar's colored sections (protein, carbs, fat, other); without them the bar is one fill. */
  sections?: readonly BarSection[];
  /** What a screen reader hears for the bar, in place of the plain "477 of 2,000". */
  summary?: string;
  /** This week's calories so far, for the weekly goal. */
  week?: { total: number; estimated: boolean; partial: boolean };
  /** More text buttons beside "Edit goal" (the Log's "This week"). */
  actions?: ReactNode;
  /** Shown right under the bar (the Log's macro legend). */
  children?: ReactNode;
}) {
  const { type, colors } = useTheme();
  // The bar grows to today's total when the Log opens and slides when an entry changes it; still with Reduce motion on.
  const reduced = useReducedMotion();
  const [filled, set_filled] = useState(reduced);
  useEffect(() => {
    const timer = setTimeout(() => set_filled(true), 0);
    return () => clearTimeout(timer);
  }, []);
  const grow = reduced ? null : ({ transitionProperty: "width", transitionDuration: 450, transitionTimingFunction: "ease-out" } as const);
  const styles = useThemedStyles(create_styles);
  const [editing, set_editing] = useState(false);
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  const tracked = tracked_goal(goals);
  const goal = tracked?.track === "daily" ? tracked.goal : null;
  const remainder = goal == null ? 0 : goal - total;

  return (
    <View style={bare ? styles.bare : styles.panel}>
      {!bare && (
        <Text style={type.heading} accessibilityRole="header">
          {"Today's calories"}
        </Text>
      )}
      {(entries.length > 0 || goal === null) && (
        <Text style={type.title} accessibilityLiveRegion="polite">
          {calorie_total(entries)}
        </Text>
      )}
      {missing > 0 && <MissingCalorieAction count={missing} on_press={on_missing} />}
      {at_least && <Text style={type.muted}>Some recipe estimates are lower bounds.</Text>}
      {goal != null && (
        <>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Daily calorie goal"
            accessibilityValue={{
              min: 0,
              max: goal,
              now: Math.min(goal, total),
              text: summary ?? `${total.toLocaleString()} of ${goal.toLocaleString()}`,
            }}
            style={styles.track}
            testID="calorie-bar"
          >
            {sections ? (
              sections.map((section) => (
                <Animated.View
                  key={section.key}
                  testID={`bar-${section.key}`}
                  style={[
                    styles.section,
                    grow,
                    { width: `${filled ? section.width * 100 : 0}%`, backgroundColor: colors[`macro_${section.key}`] },
                  ]}
                />
              ))
            ) : (
              <Animated.View
                style={[
                  grow,
                  { height: 14, width: `${filled ? Math.min(100, (total / goal) * 100) : 0}%`, backgroundColor: colors.accentInk },
                ]}
              />
            )}
          </View>
          <Text
            style={type.muted}
          >{`${estimated ? "About " : ""}${total.toLocaleString()} of ${goal.toLocaleString()} · ${Math.abs(remainder).toLocaleString()} ${remainder >= 0 ? "left" : "over"}${missing ? " · partial" : ""}`}</Text>
        </>
      )}
      {children}
      {tracked?.track === "weekly" && week && (
        <WeeklyProgress total={week.total} goal={tracked.goal} estimated={week.estimated} partial={week.partial} />
      )}
      {editing && goals ? (
        <GoalEditor goals={goals} on_save={on_goals} on_saved={() => set_editing(false)} on_cancel={() => set_editing(false)} />
      ) : (
        <View style={styles.actions}>
          {goals !== undefined && (
            <LogTextAction label={tracked ? "Edit goal" : "Set a goal"} icon="create-outline" on_press={() => set_editing(true)} />
          )}
          {actions}
        </View>
      )}
    </View>
  );
}

export function MissingCalorieAction({ count, on_press }: { count: number; on_press: () => void }) {
  return <LogTextAction label={`${count} ${count === 1 ? "entry" : "entries"} missing calories`} on_press={on_press} />;
}

export { ManualLogForm } from "./ManualLogForm";

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    panel: { backgroundColor: colors.surface, padding: 16, borderRadius: 16, gap: 8, marginVertical: 8 },
    bare: { gap: 8 },
    // A thin line of the card's own color between sections, so neighbors stay apart even where colors look alike.
    track: { height: 14, borderRadius: 7, overflow: "hidden", backgroundColor: colors.raised, flexDirection: "row" },
    section: { height: 14, borderRightWidth: 2, borderRightColor: colors.surface },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4 },
    thinTrack: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.raised },
    thinFill: { height: 8 },
  });
