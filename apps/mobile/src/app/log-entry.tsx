// Edit or delete a manual entry or a saved recipe portion.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { remember_removal } from "../log/removalUndo";
import { ActionRow } from "../ui/ActionRow";
import { useApp } from "../AppContext";
import { open_logged_recipe } from "../log/openLogged";
import { AmountControl, LogInput, PortionCaloriesInput, WhenControl } from "../log/LogControls";
import { calorie_input, estimate_for_portion } from "../log/calories";
import { amount_label, type LogEntry } from "../log/portionLog";
import { entry_source } from "../log/logDisplay";
import { NutrientGrid } from "../recipes/NutritionPanel";
import { useHealthSettings } from "../health/useHealth";
import { entry_extras, estimate_nutrient_parts, extras_summary } from "../log/extras";
import { fill_pending } from "../log/pendingEstimates";
import { done_haptic } from "../ui/haptics";
import { nutrient_rows, scale_nutrients } from "../recipes/nutrition";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

export default function LogEntryScreen() {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { log, set_current, api, user } = useApp();
  const [refreshing, set_refreshing] = useState(false);
  // A quiet line (not an error) when nutrition can't be estimated yet.
  const [note, set_note] = useState<string | null>(null);
  const { show_calories } = useHealthSettings();
  const { id, focus } = useLocalSearchParams<{ id?: string; focus?: string }>();
  const [entry, set_entry] = useState<LogEntry | null | undefined>(undefined);
  const [name, set_name] = useState("");
  const [calories, set_calories] = useState("");
  const [amount, set_amount] = useState(1);
  const [at, set_at] = useState("");
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  // A save that finishes after the person pressed Back must not go Back again: that would close the screen they're on
  // now. "Open recipe" and "Delete entry" wait while a save runs, so nothing else opens above this screen meanwhile.
  const mounted = useRef(true);
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = log && id ? await log.get(id).catch(() => null) : null;
      if (!live) return;
      set_entry(found);
      if (found) {
        set_name(found.manual ? found.name : "");
        set_calories(found.calories === undefined ? "" : String(found.calories));
        set_amount(found.manual ? 1 : found.amount);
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
  const title = entry.manual ? entry.name : entry.recipe.title;
  const changed =
    at !== entry.at || calories !== String(entry.calories ?? "") || (entry.manual ? name !== entry.name : amount !== entry.amount);
  async function save() {
    if (!log || !entry || busy) return;
    const value = calorie_input(calories);
    if (value === undefined || (entry.manual && value === null && entry.calories !== undefined))
      return set_problem("Enter a whole number of calories.");
    if (entry.manual && !name.trim()) return set_problem("Enter a food or drink name.");
    set_busy(true);
    set_problem(null);
    try {
      await log.update(entry.id, {
        at,
        ...(entry.manual && (value === null || value === entry.calories) ? {} : { calories: value }),
        ...(entry.manual ? { name } : { amount }),
      });
      done_haptic();
      if (mounted.current && focused.current) router.back();
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't save the change. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  async function remove() {
    if (!log || !entry || busy) return;
    set_busy(true);
    try {
      await log.remove(entry.id);
      remember_removal(log, entry);
      if (mounted.current && focused.current) router.back();
      set_busy(false);
    } catch {
      set_problem("Couldn't delete it. Please try again.");
      set_busy(false);
    }
  }
  // A typed entry's nutrition, from its estimate: protein, carbs and fat first, then the rest ("—" where not known).
  const manual_nutrition = entry.manual && entry.extras ? estimate_nutrient_parts(entry.extras, entry.kind === "cocktail") : null;
  async function refresh_nutrition() {
    if (!entry?.manual || !log || !user || refreshing) return;
    set_refreshing(true);
    set_note(null);
    try {
      const asked = await log.refresh_nutrition(entry.id);
      if (asked) await fill_pending(log, api, user.uid, asked);
      const fresh = await log.get(entry.id);
      if (!mounted.current) return;
      if (fresh?.manual && !fresh.pending) set_entry(fresh);
      else set_note("No estimate right now. The nutrition fills in by itself when it can.");
    } catch {
      if (mounted.current) set_note("No estimate right now. The nutrition fills in by itself when it can.");
    } finally {
      if (mounted.current) set_refreshing(false);
    }
  }
  const nutrition = entry.manual ? undefined : entry.nutrition;
  const rows = nutrition
    ? nutrient_rows(scale_nutrients(nutrition.per_serving, amount), nutrition.at_least).filter(
        (row) => row.key !== "calories" || (show_calories && !calories.trim()),
      )
    : [];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Text style={[type.heading, { marginTop: 0 }]} accessibilityRole="header">
          {title}
        </Text>
        <Text style={type.muted}>
          {entry.manual ? entry_source(entry) : `${entry.kind === "cocktail" ? "Drink" : "Meal"} · ${entry_source(entry)} version`}
        </Text>
        {entry.manual ? (
          <>
            <LogInput label="Food or drink name" value={name} on_change={set_name} />
            {show_calories ? (
              <LogInput label="Calories eaten or drunk" value={calories} on_change={set_calories} numeric />
            ) : (
              !!extras_summary(entry_extras(entry)) && <Text style={type.body}>{extras_summary(entry_extras(entry))}</Text>
            )}
          </>
        ) : (
          <>
            <View style={{ height: 16 }} />
            <AmountControl kind={entry.kind} amount={amount} on_change={set_amount} />
            {show_calories && (
              <PortionCaloriesInput
                value={calories}
                estimate={estimate_for_portion(entry, amount)}
                on_change={set_calories}
                auto_focus={focus === "calories"}
                at_least={nutrition?.at_least.includes("calories")}
              />
            )}
          </>
        )}
        <View style={{ height: 16 }} />
        <WhenControl at={at} now={new Date()} on_change={set_at} />
        {nutrition && rows.length > 0 && (
          <View testID="log-nutrition">
            <Text style={type.heading}>Nutrition</Text>
            <Text style={type.muted}>{`For ${amount_label(entry.kind, amount)}, from the recipe as you logged it.`}</Text>
            <NutrientGrid rows={rows} />
          </View>
        )}
        {entry.manual && (
          <View testID="log-manual-nutrition">
            <Text style={type.heading}>Nutrition</Text>
            {manual_nutrition ? (
              <>
                <Text style={type.body} accessibilityLabel={manual_nutrition.main_spoken}>
                  {manual_nutrition.main}
                </Text>
                <Text style={type.body} accessibilityLabel={manual_nutrition.more_spoken}>
                  {manual_nutrition.more}
                </Text>
                <Text style={type.muted}>
                  {entry.estimated || entry.calories === undefined
                    ? "Estimated from what you entered. — means not known."
                    : "Estimated from what you entered; the calories are yours. — means not known."}
                </Text>
              </>
            ) : (
              <Text style={type.muted}>{entry.pending ? "Still being estimated." : "No protein, carbs or fat for this entry yet."}</Text>
            )}
            <ActionRow
              icon="refresh-outline"
              title={manual_nutrition ? "Refresh nutrition" : "Fill in nutrition"}
              detail={entry.calories !== undefined && !entry.estimated ? "Keeps your calories" : undefined}
              busy={refreshing}
              disabled={busy || refreshing || changed}
              onPress={() => void refresh_nutrition()}
            />
            {note && <Notice>{note}</Notice>}
          </View>
        )}
        {problem && <Notice tone="error">{problem}</Notice>}
        <View style={{ height: 12 }} />
        <Button label="Save changes" busy={busy} disabled={!changed} onPress={() => void save()} />
        {!entry.manual && (
          <ActionRow
            icon="book-outline"
            title="Open recipe"
            disabled={busy}
            onPress={() => {
              if (!busy) void open_logged_recipe(entry, set_current);
            }}
          />
        )}
        <ActionRow icon="trash-outline" title="Delete entry" disabled={busy} onPress={() => void remove()} />
      </ScrollView>
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    pad: { padding: 20, paddingBottom: 40, backgroundColor: colors.background, flexGrow: 1 },
  });
