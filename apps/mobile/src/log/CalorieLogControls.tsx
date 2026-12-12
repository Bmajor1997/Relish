import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { calorie_summary } from "./calories";
import { LogTextAction } from "./LogControls";
import { type LogEntry } from "./portionLog";
import { tracked_goal, weekly_progress_summary, weekly_progress_text, type CalorieGoals } from "../health/logFacts";
import { GoalEditor } from "./GoalEditor";
import { goal_percent, type BarSection } from "../health/macros";
import { MacroRing } from "./MacroRing";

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
  const { type } = useTheme();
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
      {/* The lead: today's calories on the left and the ring on the right, toward the goal or (without one) the day's mix. */}
      <View style={styles.lead}>
        <View style={styles.leadText}>
          {(entries.length > 0 || goal === null) && (
            <Text style={type.title} accessibilityLiveRegion="polite">
              {calorie_total(entries)}
            </Text>
          )}
          {goal != null && (
            <Text
              style={type.muted}
            >{`${estimated ? "About " : ""}${Math.abs(remainder).toLocaleString()} ${remainder >= 0 ? "left of" : "over"} ${goal.toLocaleString()}${missing ? " · partial" : ""}`}</Text>
          )}
        </View>
        {goal != null ? (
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
            testID="calorie-bar"
          >
            <MacroRing sections={sections ?? [{ key: "other", label: "Calories", calories: total, width: Math.min(1, total / goal) }]}>
              <Text style={[type.title, styles.ringNumber]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>
                {goal_percent(total, goal)}
              </Text>
              <Text style={[type.label, styles.ringCaption]} maxFontSizeMultiplier={1.3}>
                OF GOAL
              </Text>
            </MacroRing>
          </View>
        ) : (
          sections &&
          sections.length > 0 && (
            // Without a goal the ring is the day's mix; the legend under it says the same in words.
            <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <MacroRing sections={sections}>
                <Text style={[type.title, styles.ringNumber]} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>
                  {total.toLocaleString()}
                </Text>
                <Text style={[type.label, styles.ringCaption]} maxFontSizeMultiplier={1.3}>
                  CAL
                </Text>
              </MacroRing>
            </View>
          )
        )}
      </View>
      {missing > 0 && <MissingCalorieAction count={missing} on_press={on_missing} />}
      {at_least && <Text style={type.muted}>Some recipe estimates are lower bounds.</Text>}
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
    lead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 16 },
    leadText: { flex: 1, minWidth: 160, gap: 4 },
    ringNumber: { fontVariant: ["tabular-nums"], textAlign: "center" },
    ringCaption: { textAlign: "center", marginTop: 2 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4 },
    thinTrack: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.raised },
    thinFill: { height: 8 },
  });
