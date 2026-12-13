import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { open_kitchen } from "../planner/kitchen";
import type { Diet, Kind, Recipe } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { UndoBar } from "../ui/UndoBar";
import { AmountControl, CompactLogTime, LogInput, LogTextAction } from "./LogControls";
import { LogSheet } from "./LogSheet";
import { calorie_input, estimate_for_portion } from "./calories";
import { added_message } from "./logDisplay";
import { log_entry_for } from "./logEntry";
import { entry_extras, extras_summary } from "./extras";
import { useHealthSettings } from "../health/useHealth";
import { amount_label, local_at, version_label, type PortionEntry } from "./portionLog";
import { done_haptic } from "../ui/haptics";
import { IconAction } from "../ui/IconAction";

export function AddToLog({
  kind,
  recipe,
  diet,
  bundled_id,
  saved_id,
  mine,
  estimated_calories,
  trigger = "button",
}: {
  /** "action": the recipe page's "Log it" icon button in its action row; "button": a full-width button. */
  trigger?: "button" | "action";
  kind: Kind;
  recipe: Recipe;
  diet: Diet | null;
  bundled_id?: string | null;
  saved_id?: string | null;
  mine?: boolean;
  estimated_calories?: number;
}) {
  const { log } = useApp();
  const { show_calories } = useHealthSettings();
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [open, set_open] = useState(false);
  const [amount, set_amount] = useState(1);
  const [calories, set_calories] = useState("");
  const [editing, set_editing] = useState(false);
  const [at, set_at] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  const [added, set_added] = useState<PortionEntry | null>(null);
  const [undo_problem, set_undo_problem] = useState(false);
  const saving = useRef(false);
  const undoing = useRef(false);
  const expire_undo = useCallback(() => set_added(null), []);

  const start = () => {
    if (!log) {
      router.push("/sign-in");
      return;
    }
    set_amount(1);
    set_calories("");
    set_editing(false);
    set_at(null);
    set_problem(null);
    set_undo_problem(false);
    set_open(true);
  };
  const entry = open ? log_entry_for(kind, recipe, { diet, amount, at: at ?? "", bundled_id, saved_id, mine, estimated_calories }) : null;
  const estimate = entry ? estimate_for_portion(entry, amount) : null;
  const lower_bound = entry?.nutrition?.at_least.includes("calories");
  const estimate_label =
    estimate === null ? "Calories unknown" : `${lower_bound ? "At least" : "About"} ${estimate.toLocaleString()} calories`;

  async function save() {
    if (!log || !entry || saving.current) return;
    const override = calorie_input(calories);
    if (override === undefined) return set_problem("Enter a whole number of calories.");
    saving.current = true;
    set_busy(true);
    set_problem(null);
    try {
      const logged = await log.add({
        ...entry,
        at: at ?? local_at(new Date()),
        ...(override !== null ? { calories: override } : {}),
      });
      done_haptic();
      set_added(logged);
      set_open(false);
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't add it to your log. Please try again.");
    } finally {
      saving.current = false;
      set_busy(false);
    }
  }

  async function undo() {
    if (!log || !added || undoing.current) return;
    undoing.current = true;
    try {
      await log.remove(added.id);
      set_added((current) => (current?.id === added.id ? null : current));
      set_undo_problem(false);
    } catch {
      set_undo_problem(true);
    } finally {
      undoing.current = false;
    }
  }

  return (
    <View style={trigger === "action" ? { flex: 1, alignItems: "center" } : styles.section}>
      {trigger === "action" ? (
        <IconAction
          icon="add-circle-outline"
          word="Log it"
          hint="Opens Add to log, to record that you had this. Optional."
          on_press={start}
        />
      ) : (
        <Button
          label="Add to log"
          variant="secondary"
          onPress={start}
          hint="Records that you had this, in Kitchen’s Portion log. Optional."
        />
      )}
      {added && log && (
        <>
          <UndoBar
            key={added.id}
            name={recipe.title}
            message={added_message(added)}
            undo_label={`Undo adding ${added.recipe.title}`}
            on_undo={() => void undo()}
            on_expire={expire_undo}
          />
          <LogTextAction label="View log" on_press={() => open_kitchen("log")} />
        </>
      )}
      {undo_problem && <Notice tone="error">{"Couldn't undo the addition. You can remove it in Kitchen → Log."}</Notice>}
      {open && (
        <LogSheet
          title="Add to log"
          busy={busy}
          close={() => {
            if (!saving.current) set_open(false);
          }}
          footer={
            <>
              {problem && <Notice tone="error">{problem}</Notice>}
              <Button label={`Log ${amount_label(kind, amount)}`} busy={busy} onPress={() => void save()} />
            </>
          }
        >
          <Text style={type.muted}>{`${recipe.title} · ${version_label(kind, recipe, diet)}`}</Text>
          <View style={styles.portion}>
            <AmountControl kind={kind} amount={amount} on_change={set_amount} />
            {show_calories ? (
              <View style={styles.calorieSummary} accessibilityLiveRegion="polite">
                <Text style={type.body}>{calories.trim() ? "Using your entered total" : estimate_label}</Text>
                {!editing && <LogTextAction label="Edit calories" on_press={() => set_editing(true)} />}
              </View>
            ) : (
              !!entry &&
              !!extras_summary(entry_extras({ ...entry, id: "" })) && (
                <Text style={type.body} accessibilityLiveRegion="polite">
                  {extras_summary(entry_extras({ ...entry, id: "" }))}
                </Text>
              )
            )}
            {show_calories && editing && (
              <>
                <LogInput
                  label="Calories for this portion"
                  value={calories}
                  on_change={set_calories}
                  numeric
                  placeholder={estimate === null ? "Unknown" : String(estimate)}
                />
                <Text style={type.muted}>
                  {calories.trim()
                    ? "Your entered total stays the same if you change the portion."
                    : estimate === null
                      ? "Leave blank if you don’t know."
                      : "Enter a total for the portion you had."}
                </Text>
                <LogTextAction
                  label={estimate === null ? "Leave calories unknown" : "Use estimate"}
                  on_press={() => {
                    set_calories("");
                    set_editing(false);
                    set_problem(null);
                  }}
                />
              </>
            )}
          </View>
          <CompactLogTime at={at} on_change={set_at} />
        </LogSheet>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    section: { marginTop: 12 },
    portion: { marginTop: 12, padding: 16, borderRadius: 16, backgroundColor: colors.raised },
    calorieSummary: {
      marginTop: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
      flexWrap: "wrap",
    },
  });
