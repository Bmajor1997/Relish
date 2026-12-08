import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Kind } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { calorie_input, calorie_summary } from "./calories";
import { LogInput, WhenControl } from "./LogControls";
import { local_at, type LogEntry, type PortionLogStore } from "./portionLog";

export function calorie_total(entries: LogEntry[]) {
  const { total, missing, at_least, estimated } = calorie_summary(entries);
  const amount = `${total.toLocaleString()} calories`;
  if (entries.length > 0 && missing === entries.length) return "Calories unknown";
  const label = at_least ? `At least ${amount}` : estimated ? `About ${amount}` : amount;
  return missing > 0 ? `${label} logged · incomplete` : label;
}

export function DailyCalories({
  entries,
  goal,
  on_goal,
}: {
  entries: LogEntry[];
  goal: number | null | undefined;
  on_goal: (goal: number | null) => Promise<void>;
}) {
  const { type } = useTheme();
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
    <View style={styles.panel}>
      <Text style={type.heading} accessibilityRole="header">
        Today&apos;s calories
      </Text>
      <Text style={type.title} accessibilityLiveRegion="polite">
        {calorie_total(entries)}
      </Text>
      {missing > 0 && <Text style={type.muted}>{`${missing} ${missing === 1 ? "entry has" : "entries have"} no calorie amount yet.`}</Text>}
      {at_least && <Text style={type.muted}>Some recipe estimates are lower bounds.</Text>}
      {goal != null && (
        <>
          <Text style={type.body}>{`Daily goal: ${goal.toLocaleString()} calories`}</Text>
          {missing === 0 && !at_least && (
            <Text style={type.muted}>
              {remainder === 0
                ? estimated
                  ? "Approximately at your goal"
                  : "At your goal"
                : `${estimated ? "About " : ""}${Math.abs(remainder).toLocaleString()} calories ${remainder > 0 ? "left" : "above your goal"}`}
            </Text>
          )}
        </>
      )}
      {draft !== null ? (
        <>
          <LogInput label="Daily calorie goal" value={draft} on_change={set_draft} numeric />
          <Text style={type.muted}>Leave blank to remove your goal.</Text>
          {problem !== "" && <Notice tone="error">{problem}</Notice>}
          <Button label="Save goal" busy={busy} onPress={() => void save_goal()} />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => set_draft(null)} />
        </>
      ) : (
        goal !== undefined && (
          <Button
            label={goal === null ? "Set a calorie goal" : "Edit calorie goal"}
            variant="secondary"
            onPress={() => {
              set_problem("");
              set_draft(goal === null ? "" : String(goal));
            }}
          />
        )
      )}
    </View>
  );
}

export function ManualLogForm({
  log,
  on_saved,
  on_cancel,
}: {
  log: PortionLogStore;
  on_saved: () => Promise<void>;
  on_cancel: () => void;
}) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [kind, set_kind] = useState<Kind>("meal");
  const [name, set_name] = useState("");
  const [calories, set_calories] = useState("");
  const [at, set_at] = useState(() => local_at(new Date()));
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState("");

  async function add() {
    if (busy) return;
    const value = calorie_input(calories);
    if (!name.trim()) return set_problem("Enter a food or drink name.");
    if (value == null) return set_problem("Enter a whole number of calories.");
    set_busy(true);
    set_problem("");
    try {
      await log.add_manual({ kind, name, calories: value, at });
      await on_saved();
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't add the entry. Please try again.");
      set_busy(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Text style={type.heading} accessibilityRole="header">
        Add food or drink
      </Text>
      <View style={styles.choices}>
        {(["meal", "cocktail"] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: value === kind }}
            accessibilityLabel={value === "meal" ? "Food" : "Drink"}
            onPress={() => set_kind(value)}
            style={[styles.choice, value === kind && styles.selected]}
          >
            <Text style={type.label}>{value === "meal" ? "Food" : "Drink"}</Text>
          </Pressable>
        ))}
      </View>
      <LogInput label="Food or drink name" value={name} on_change={set_name} />
      <LogInput label="Calories eaten or drunk" value={calories} on_change={set_calories} numeric />
      <WhenControl at={at} now={new Date()} on_change={set_at} />
      {problem !== "" && <Notice tone="error">{problem}</Notice>}
      <Button label="Save entry" busy={busy} onPress={() => void add()} />
      <Button label="Cancel" disabled={busy} variant="secondary" onPress={on_cancel} />
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    panel: { backgroundColor: colors.surface, padding: 16, borderRadius: 16, gap: 8, marginVertical: 8 },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    choice: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10, minHeight: 44 },
    selected: { borderColor: colors.accentInk, backgroundColor: colors.background },
  });
