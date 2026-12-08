// "Add to log" on a recipe page opens a sheet for how much (servings or drinks,
// in quarters) and when (default: one, now), then saves a copy of the recipe and version with the per-serving
// nutrition shown on the page. Signed-out people are asked to sign in, because the log belongs to an account.
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "../AppContext";
import { open_kitchen } from "../planner/kitchen";
import type { Diet, Kind, Recipe } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { AmountControl, PortionCaloriesInput, WhenControl } from "./LogControls";
import { calorie_input, estimate_for_portion } from "./calories";
import { log_entry_for } from "./logEntry";
import { amount_label, local_at, version_label } from "./portionLog";

export function AddToLog({
  kind,
  recipe,
  diet,
  bundled_id,
  saved_id,
  mine,
  estimated_calories,
}: {
  kind: Kind;
  recipe: Recipe;
  diet: Diet | null;
  bundled_id?: string | null;
  saved_id?: string | null;
  /** The person's own recipe, so the entry reopens as theirs. */
  mine?: boolean;
  estimated_calories?: number;
}) {
  const { log } = useApp();
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const [open, set_open] = useState(false);
  const [amount, set_amount] = useState(1);
  const [calories, set_calories] = useState("");
  const [at, set_at] = useState(() => local_at(new Date()));
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  const [done, set_done] = useState<string | null>(null);

  const start = () => {
    if (!log) {
      router.push("/sign-in");
      return;
    }
    set_amount(1);
    set_calories("");
    set_at(local_at(new Date()));
    set_problem(null);
    set_open(true);
  };
  const entry = log_entry_for(kind, recipe, { diet, amount, at, bundled_id, saved_id, mine, estimated_calories });
  async function save() {
    if (!log || busy) return;
    const override = calorie_input(calories);
    if (override === undefined) return set_problem("Enter a whole number of calories.");
    set_busy(true);
    set_problem(null);
    try {
      await log.add({ ...entry, ...(override !== null ? { calories: override } : {}) });
      set_open(false);
      set_done(`Logged ${amount_label(kind, amount)} of ${recipe.title}.`);
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't add it to your log. Please try again.");
    } finally {
      set_busy(false);
    }
  }

  return (
    <View style={{ marginTop: 10 }}>
      <Button
        label="Add to log"
        variant="secondary"
        onPress={start}
        hint="Records that you had this, in Kitchen’s Portion log. Optional."
      />
      {done && (
        <View style={styles.doneRow} accessibilityLiveRegion="polite">
          <Text style={[type.muted, { flex: 1 }]}>{done}</Text>
          <Pressable accessibilityRole="button" onPress={() => open_kitchen("log")} hitSlop={8}>
            <Text style={styles.link}>View log</Text>
          </Pressable>
        </View>
      )}
      {open && (
        <Modal transparent visible animationType="slide" onRequestClose={() => set_open(false)} statusBarTranslucent>
          <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={() => set_open(false)} />
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}
            keyboardShouldPersistTaps="handled"
            accessibilityViewIsModal
          >
            <Text style={type.heading} accessibilityRole="header">
              Add to log
            </Text>
            <Text style={type.muted} numberOfLines={2}>
              {`${recipe.title} · ${version_label(kind, recipe, diet)}`}
            </Text>
            <View style={{ height: 12 }} />
            <AmountControl kind={kind} amount={amount} on_change={set_amount} />
            <View style={{ height: 16 }} />
            <PortionCaloriesInput value={calories} estimate={estimate_for_portion(entry, amount)} on_change={set_calories} />
            <WhenControl at={at} now={new Date()} on_change={set_at} />
            <Text style={[type.muted, { marginTop: 10 }]}>{"Your log stays on this phone for your account. It isn't synced."}</Text>
            {problem && <Notice tone="error">{problem}</Notice>}
            <Button label={`Log ${amount_label(kind, amount)}`} busy={busy} onPress={() => void save()} />
            <Button label="Cancel" variant="secondary" onPress={() => set_open(false)} />
          </ScrollView>
        </Modal>
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheetScroll: { flexGrow: 0, maxHeight: "85%", backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
    sheet: { padding: 20, gap: 4 },
    doneRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 },
    link: { color: colors.accentInk, fontWeight: "600", fontSize: 16 },
  });
