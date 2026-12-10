import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { calorie_input, calorie_summary } from "./calories";
import { LogInput, LogTextAction } from "./LogControls";
import { type LogEntry } from "./portionLog";
import { check_calorie_goal } from "../health/logFacts";
import type { BarSection } from "../health/macros";

export function calorie_total(entries: LogEntry[]) {
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  const pending = entries.filter((entry) => entry.manual && entry.pending).length;
  const amount = `${total.toLocaleString()} calories`;
  if (entries.length > 0 && missing === entries.length) return pending ? "Calories pending" : "Calories unknown";
  const label = at_least ? `At least ${amount}` : estimated ? `About ${amount}` : amount;
  return missing > 0 ? `${label} logged · partial${pending ? " + pending" : ""}` : label;
}

export function DailyCalories({
  entries,
  goal,
  on_goal,
  on_missing,
  bare = false,
  sections,
  summary,
  children,
}: {
  entries: LogEntry[];
  /** Inside the Log's Today card, which draws the card and the "Today" heading. */
  bare?: boolean;
  goal: number | null | undefined;
  on_goal: (goal: number | null) => Promise<void>;
  on_missing: () => void;
  /** The bar's colored sections (protein, carbs, fat, other); without them the bar is one accent fill. */
  sections?: readonly BarSection[];
  /** What a screen reader hears for the bar, in place of the plain "477 of 2,000". */
  summary?: string;
  /** Shown right under the bar (the Log's macro legend). */
  children?: ReactNode;
}) {
  const { type, colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [draft, set_draft] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState("");
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  const remainder = goal == null ? 0 : goal - total;

  async function save_goal() {
    if (busy || draft === null) return;
    const value = calorie_input(draft);
    if (value === undefined || value === 0) return set_problem("Enter a whole number greater than zero, or leave it blank.");
    // Under 1,200 or over 6,000: a calm note, and the last goal stays.
    if (value !== null) {
      const checked = check_calorie_goal(value);
      if (!checked.ok) return set_problem(checked.message);
    }
    set_busy(true);
    set_problem("");
    try {
      await on_goal(value);
      set_draft(null);
    } catch {
      set_problem("Couldn't save your goal. Please try again.");
    } finally {
      set_busy(false);
    }
  }

  return (
    <View style={bare ? styles.bare : styles.panel}>
      <Text style={type.label} accessibilityRole="header">
        {bare ? "Calories" : "Today's calories"}
      </Text>
      <Text style={type.title} accessibilityLiveRegion="polite">
        {calorie_total(entries)}
      </Text>
      {missing > 0 && <MissingCalorieAction count={missing} on_press={on_missing} />}
      {at_least && <Text style={type.muted}>Some recipe estimates are lower bounds.</Text>}
      {goal != null && (
        <>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={summary ?? "Daily calorie goal"}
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
                <View
                  key={section.key}
                  testID={`bar-${section.key}`}
                  style={[styles.section, { width: `${section.width * 100}%`, backgroundColor: colors[`macro_${section.key}`] }]}
                />
              ))
            ) : (
              <View style={{ height: 14, width: `${Math.min(100, (total / goal) * 100)}%`, backgroundColor: colors.accentInk }} />
            )}
          </View>
          <Text
            style={type.muted}
          >{`${estimated ? "About " : ""}${total.toLocaleString()} of ${goal.toLocaleString()} · ${Math.abs(remainder).toLocaleString()} ${remainder >= 0 ? "left" : "over"}${missing ? " · partial" : ""}`}</Text>
        </>
      )}
      {children}
      {draft !== null ? (
        <>
          <LogInput label="Daily calorie goal" value={draft} on_change={set_draft} numeric />
          <Text style={type.muted}>Leave blank to remove your goal.</Text>
          {problem !== "" && <Notice>{problem}</Notice>}
          <Button label="Save goal" busy={busy} onPress={() => void save_goal()} />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => set_draft(null)} />
        </>
      ) : (
        goal !== undefined && (
          <LogTextAction
            label={goal === null ? "Set a goal" : "Edit goal"}
            on_press={() => {
              set_problem("");
              set_draft(goal === null ? "" : String(goal));
            }}
          />
        )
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
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  });
