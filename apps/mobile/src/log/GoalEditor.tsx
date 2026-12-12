// The calorie goal editor, used by "Edit goal" on the Log's Today card and in Settings → Health & nutrition. A Daily |
// Weekly choice (SegmentedTabs) picks the goal the Log tracks. Typing one fills in the other as a suggestion (daily × 7,
// or weekly ÷ 7) while that one is blank or still a suggestion; a goal the person chose (or saved) is never replaced.
// Either can be changed before saving. Daily goals run 1,200 to 6,000, weekly 8,400 to 42,000,
// with the same gentle note below the minimum. A blank tracked goal removes it.
import { useState } from "react";
import { Text, View } from "react-native";
import {
  check_calorie_goal,
  check_weekly_goal,
  suggest_daily,
  suggest_weekly,
  type CalorieGoals,
  type GoalTrack,
} from "../health/logFacts";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Button, Notice, useTheme } from "../ui/theme";
import { calorie_input } from "./calories";
import { LogInput } from "./LogControls";
import { done_haptic } from "../ui/haptics";

const TRACKS = [
  { key: "daily", label: "Daily", accessibility_label: "Daily goal" },
  { key: "weekly", label: "Weekly", accessibility_label: "Weekly goal, Monday to Sunday" },
] as const;

/** Parses a goal field: a whole number, blank (null), or undefined for anything else. Weekly goals can be over 99,999. */
function goal_input(text: string): number | null | undefined {
  const value = text.replace(/,/g, "").trim();
  if (!value) return null;
  if (!/^\d+$/.test(value)) return undefined;
  return Number(value);
}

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
  const [track, set_track] = useState<GoalTrack>(goals.track);
  const [drafts, set_drafts] = useState({ daily: as_text(goals.daily), weekly: as_text(goals.weekly) });
  // Which fields hold only a suggestion (or nothing), so they may be filled in from the other one.
  const [suggested, set_suggested] = useState({ daily: goals.daily === null, weekly: goals.weekly === null });
  const [problem, set_problem] = useState("");
  const [busy, set_busy] = useState(false);

  function change(which: GoalTrack, text: string) {
    set_problem("");
    const value = which === "daily" ? calorie_input(text) : goal_input(text);
    // The other goal follows as a suggestion only while it is blank or still a suggestion: one the person chose stays.
    const other = which === "daily" ? "weekly" : "daily";
    const may_fill = suggested[other] || !drafts[other].trim();
    const suggestion =
      may_fill && typeof value === "number" && value > 0 ? String(which === "daily" ? suggest_weekly(value) : suggest_daily(value)) : null;
    set_drafts((current) => ({ ...current, [which]: text, ...(suggestion !== null ? { [other]: suggestion } : {}) }));
    // A cleared field can take a suggestion again; a typed one is the person's own.
    set_suggested((current) => ({ ...current, [which]: !text.trim(), ...(suggestion !== null ? { [other]: true } : {}) }));
  }

  function read(which: GoalTrack): { ok: true; value: number | null } | { ok: false; message: string } {
    const value = which === "daily" ? calorie_input(drafts.daily) : goal_input(drafts.weekly);
    if (value === undefined || value === 0) return { ok: false, message: "Enter a whole number greater than zero, or leave it blank." };
    if (value === null) return { ok: true, value: null };
    const checked = which === "daily" ? check_calorie_goal(value) : check_weekly_goal(value);
    return checked.ok ? { ok: true, value: checked.goal } : { ok: false, message: checked.message };
  }

  async function save() {
    if (busy) return;
    const other: GoalTrack = track === "daily" ? "weekly" : "daily";
    const chosen = read(track);
    if (!chosen.ok) return set_problem(chosen.message);
    const second = read(other);
    if (!second.ok) return set_problem(`${other === "daily" ? "Daily" : "Weekly"} goal: ${second.message}`);
    const next: CalorieGoals =
      track === "daily" ? { daily: chosen.value, weekly: second.value, track } : { daily: second.value, weekly: chosen.value, track };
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

  const daily = calorie_input(drafts.daily);
  const weekly = goal_input(drafts.weekly);
  return (
    <View style={{ gap: 8 }} testID="goal-editor">
      <SegmentedTabs
        items={TRACKS}
        selected_key={track}
        onSelect={(key) => {
          set_problem("");
          const next = key as GoalTrack;
          const other = next === "daily" ? "weekly" : "daily";
          const value = Number(drafts[other]);
          if (!drafts[next].trim() && Number.isFinite(value) && value > 0)
            set_drafts((old) => ({ ...old, [next]: String(next === "weekly" ? suggest_weekly(value) : suggest_daily(value)) }));
          set_track(next);
        }}
        accessibility_label="Which calorie goal to track"
      />
      {track === "daily" ? (
        <>
          <LogInput
            key="daily"
            auto_focus
            select_all
            label="Daily calorie goal"
            value={drafts.daily}
            on_change={(text) => change("daily", text)}
            numeric
          />
          <Text style={type.muted}>
            {typeof daily === "number" && daily > 0
              ? `That's ${suggest_weekly(daily).toLocaleString("en-US")} a week. Leave blank to remove your goal.`
              : "Leave blank to remove your goal."}
          </Text>
        </>
      ) : (
        <>
          <LogInput
            key="weekly"
            auto_focus
            select_all
            label="Weekly calorie goal"
            value={drafts.weekly}
            on_change={(text) => change("weekly", text)}
            numeric
          />
          <Text style={type.muted}>
            {typeof weekly === "number" && weekly > 0
              ? `Monday to Sunday. That's about ${suggest_daily(weekly).toLocaleString("en-US")} a day. Leave blank to remove it.`
              : "Monday to Sunday. Leave blank to remove it."}
          </Text>
        </>
      )}
      {problem !== "" && <Notice>{problem}</Notice>}
      <Button
        label="Save goal"
        hint={track === "weekly" ? "The Log will track your weekly goal" : "The Log will track your daily goal"}
        busy={busy}
        onPress={() => void save()}
      />
      {on_cancel && <Button label="Cancel" variant="secondary" disabled={busy} onPress={on_cancel} />}
    </View>
  );
}
