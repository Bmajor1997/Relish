// One Portion log entry: change how much or when, delete it, or open the recipe as it was logged. A meal shows the
// nutrition it was logged with, scaled to the amount; a drink shows only the drink and its version.
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { UndoBar } from "../ui/UndoBar";
import { ActionRow } from "../ui/ActionRow";
import { useApp } from "../AppContext";
import { open_logged_recipe } from "../log/openLogged";
import { AmountControl, WhenControl } from "../log/LogControls";
import { amount_label, type PortionEntry } from "../log/portionLog";
import { NutrientGrid } from "../recipes/NutritionPanel";
import { nutrient_rows, scale_nutrients } from "../recipes/nutrition";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

export default function LogEntryScreen() {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { log, set_current } = useApp();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [entry, set_entry] = useState<PortionEntry | null | undefined>(undefined);
  const [amount, set_amount] = useState(1);
  const [at, set_at] = useState("");
  const [busy, set_busy] = useState(false);
  const [removed, set_removed] = useState<PortionEntry | null>(null);
  const expire_undo = useCallback(() => {
    set_removed(null);
    // This screen can stay mounted under an opened recipe. Expiry must never pop that route.
    set_entry(null);
  }, []);
  const [problem, set_problem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = log && id ? await log.get(id).catch(() => null) : null;
      if (!live) return;
      set_entry(found);
      if (found) {
        set_amount(found.amount);
        set_at(found.at);
      }
    })();
    return () => {
      live = false;
    };
  }, [log, id]);

  if (entry === undefined) return null;
  if (entry === null || !log) {
    return (
      <View style={styles.pad}>
        <Text style={type.body}>{"This entry isn't in your log any more."}</Text>
        <Button label="Back" onPress={() => router.back()} />
      </View>
    );
  }
  const changed = amount !== entry.amount || at !== entry.at;
  async function save() {
    if (!log || !entry) return;
    set_busy(true);
    set_problem(null);
    try {
      await log.update(entry.id, { amount, at });
      router.back();
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't save the change. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  async function remove() {
    if (!log || !entry) return;
    set_busy(true);
    try {
      await log.remove(entry.id);
      set_removed(entry);
      set_busy(false);
    } catch {
      set_problem("Couldn't delete it. Please try again.");
      set_busy(false);
    }
  }
  const rows = entry.nutrition ? nutrient_rows(scale_nutrients(entry.nutrition.per_serving, amount), entry.nutrition.at_least) : [];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text style={[type.heading, { marginTop: 0 }]} accessibilityRole="header">
          {entry.recipe.title}
        </Text>
        <Text style={type.muted}>{`${entry.kind === "cocktail" ? "Drink" : "Meal"} · ${entry.version} version`}</Text>
        <View style={{ height: 16 }} />
        <AmountControl kind={entry.kind} amount={amount} on_change={set_amount} />
        <View style={{ height: 16 }} />
        <WhenControl at={at} now={new Date()} on_change={set_at} />
        {entry.kind === "meal" && entry.nutrition && (
          <View testID="log-nutrition">
            <Text style={type.heading}>Nutrition</Text>
            <Text style={type.muted}>{`For ${amount_label("meal", amount)}, from the recipe as you logged it.`}</Text>
            <NutrientGrid rows={rows} />
          </View>
        )}
        {entry.kind === "meal" && !entry.nutrition && (
          <Text style={[type.muted, { marginTop: 12 }]}>{"This recipe had no nutrition worked out when you logged it."}</Text>
        )}
        {problem && <Notice tone="error">{problem}</Notice>}
        <View style={{ height: 12 }} />
        <Button label="Save changes" busy={busy} disabled={!changed || !!removed} onPress={() => void save()} />
        <ActionRow icon="book-outline" title="Open recipe" onPress={() => void open_logged_recipe(entry, set_current)} />
        {!removed && <ActionRow icon="trash-outline" title="Delete entry" onPress={() => void remove()} />}
      </ScrollView>
      {removed && (
        <UndoBar
          name={removed.recipe.title}
          on_expire={expire_undo}
          on_undo={() => {
            void log
              .restore(removed)
              .then(() => {
                set_removed(null);
              })
              .catch(() => set_problem("Couldn't restore it. Please try again."));
          }}
        />
      )}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    pad: { padding: 20, paddingBottom: 40, backgroundColor: colors.background, flexGrow: 1 },
  });
