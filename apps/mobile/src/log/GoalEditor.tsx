// The calorie goal editor, used by "Edit goal" on the Log's Today card and in Settings → Health & nutrition. One daily
// goal, from 1,200 to 6,000, with a gentle note below the minimum. A blank goal removes it.
import { useState } from "react";
import { Text, View } from "react-native";
import { check_calorie_goal, type CalorieGoals } from "../health/logFacts";
import { Button, Notice, useTheme } from "../ui/theme";
import { calorie_input } from "./calories";
import { LogInput } from "./LogControls";
import { done_haptic } from "../ui/haptics";

const as_text = (n: number | null) => (n === null ? "" : String(n));

export function GoalEditor({
  goals,
  on_save,
  on_cancel,
  on_saved,
}: {
  goals: CalorieGoals;
  on_save: (next: CalorieGoals) => Promise<void>;
  /** Shows a Cancel button (the Log's inline editor). */
  on_cancel?: () => void;
  /** After a save that worked. */
  on_saved?: (next: CalorieGoals) => void;
}) {
  const { type } = useTheme();
  const [draft, set_draft] = useState(as_text(goals.daily));
  const [problem, set_problem] = useState("");
  const [busy, set_busy] = useState(false);

  function read(): { ok: true; value: number | null } | { ok: false; message: string } {
    const value = calorie_input(draft);
    if (value === undefined || value === 0) return { ok: false, message: "Enter a whole number greater than zero, or leave it blank." };
    if (value === null) return { ok: true, value: null };
    const checked = check_calorie_goal(value);
    return checked.ok ? { ok: true, value: checked.goal } : { ok: false, message: checked.message };
  }

  async function save() {
    if (busy) return;
    const chosen = read();
    if (!chosen.ok) return set_problem(chosen.message);
    const next: CalorieGoals = { daily: chosen.value };
    set_busy(true);
    set_problem("");
    try {
      await on_save(next);
      done_haptic();
      on_saved?.(next);
    } catch {
      set_problem("Couldn't save your goal. Please try again.");
    } finally {
      set_busy(false);
    }
  }

  return (
    <View style={{ gap: 8 }} testID="goal-editor">
      <LogInput
        auto_focus
        select_all
        label="Daily calorie goal"
        value={draft}
        on_change={(text) => {
          set_problem("");
          set_draft(text);
        }}
        numeric
      />
      <Text style={type.muted}>Leave blank to remove your goal.</Text>
      {problem !== "" && <Notice>{problem}</Notice>}
      <Button label="Save goal" hint="The Log will track your daily goal" busy={busy} onPress={() => void save()} />
      {on_cancel && <Button label="Cancel" variant="secondary" disabled={busy} onPress={on_cancel} />}
    </View>
  );
}
