import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { bundled_recipe } from "../recipes/bundled";
import type { Kind } from "../recipes/types";
import { Button, Chip, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { AmountControl, CompactLogTime, LogInput, LogTextAction } from "./LogControls";
import { LogSheet } from "./LogSheet";
import { calorie_input, estimate_for_portion } from "./calories";
import { search_log_food, type FoodMatch } from "./foodSearch";
import { log_entry_for } from "./logEntry";
import { local_at, type LogEntry, type PortionLogStore } from "./portionLog";

export function FoodLogForm({
  log,
  on_saved,
  on_cancel,
}: {
  log: PortionLogStore;
  on_saved: (entry: LogEntry) => void;
  on_cancel: () => void;
}) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [query, set_query] = useState("");
  const [pick, set_pick] = useState<FoodMatch | "manual" | null>(null);
  const [manual_kind, set_manual_kind] = useState<Kind>("meal");
  const [name, set_name] = useState("");
  const [amount, set_amount] = useState(1);
  const [calories, set_calories] = useState("");
  const [editing, set_editing] = useState(false);
  const [at, set_at] = useState<string | null>(null);
  const saving = useRef(false);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState("");
  const results = pick ? [] : search_log_food(query);
  const food = pick && pick !== "manual" && pick.type === "food" ? pick.food : null;
  const dish = pick && pick !== "manual" && pick.type === "recipe" ? pick.dish : null;
  const [recipe, set_recipe] = useState<ReturnType<typeof bundled_recipe>>(null);
  const kind = food?.kind ?? dish?.kind ?? manual_kind;
  const snapshot = recipe && dish ? log_entry_for(kind, recipe, { diet: null, amount, at: at ?? "", bundled_id: dish.id }) : null;
  const estimate = food ? Math.round(food.calories * amount) : snapshot ? estimate_for_portion(snapshot, amount) : null;
  const at_least = snapshot?.nutrition?.at_least.includes("calories");

  function select(match: FoodMatch | "manual") {
    const resolved = match !== "manual" && match.type === "recipe" ? bundled_recipe(match.dish) : null;
    if (match !== "manual" && match.type === "recipe" && !resolved) {
      set_problem("Couldn't open that recipe. Choose another result or add it by name.");
      return;
    }
    set_recipe(resolved);
    set_name(match === "manual" ? query.trim() : match.title);
    set_pick(match);
    set_amount(1);
    set_calories("");
    set_editing(false);
    set_problem("");
  }

  async function save() {
    if (!pick || saving.current) return;
    const value = calorie_input(calories);
    if (!name.trim()) return set_problem("Enter a food or drink name.");
    if (value === undefined) return set_problem("Enter a whole number of calories or leave them blank.");
    saving.current = true;
    set_busy(true);
    set_problem("");
    const timestamp = at ?? local_at(new Date());
    const override = value === null ? {} : { calories: value };
    let entry;
    try {
      entry = snapshot
        ? await log.add({ ...snapshot, ...override, at: timestamp })
        : await log.add_manual({
            kind,
            name,
            at: timestamp,
            ...override,
            ...(food ? { food_portion: { label: food.portion, amount, calories_per_portion: food.calories } } : {}),
          });
    } catch (error) {
      set_problem(error instanceof Error ? error.message : "Couldn't add the entry. Please try again.");
      saving.current = false;
      set_busy(false);
      return;
    }
    on_saved(entry);
  }

  return (
    <LogSheet
      title="Add food or drink"
      close={() => {
        if (!saving.current) on_cancel();
      }}
      busy={busy}
      footer={
        <>
          {problem !== "" && <Notice tone="error">{problem}</Notice>}
          {pick ? (
            <Button label="Save entry" busy={busy} onPress={() => void save()} />
          ) : (
            <LogTextAction label="Add without a match" on_press={() => select("manual")} />
          )}
        </>
      }
    >
      {!pick ? (
        <>
          <LogInput label="Search food or drinks" value={query} on_change={set_query} placeholder="Banana, chicken burrito, margarita…" />
          {query.trim().length > 0 && results.length === 0 && <Text style={type.muted}>No matches. You can still add it by name.</Text>}
          {results.map((item) => {
            const source = item.type === "food" ? `USDA estimate · ${item.food.portion}` : "Revel recipe";
            return (
              <Pressable
                key={`${item.type}:${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, ${source}`}
                onPress={() => select(item)}
                style={styles.result}
              >
                <Text style={type.body}>{item.title}</Text>
                <Text style={type.muted}>{source}</Text>
              </Pressable>
            );
          })}
        </>
      ) : (
        <>
          <LogTextAction
            label="Back to search"
            on_press={() => {
              if (!saving.current) {
                set_pick(null);
                set_problem("");
              }
            }}
          />
          {pick === "manual" ? (
            <>
              <View style={styles.choices}>
                <Chip label="Food" selected={kind === "meal"} onPress={() => set_manual_kind("meal")} />
                <Chip label="Drink" selected={kind === "cocktail"} onPress={() => set_manual_kind("cocktail")} />
              </View>
              <LogInput label="Food or drink name" value={name} on_change={set_name} />
            </>
          ) : (
            <>
              <Text style={type.heading} accessibilityRole="header">
                {name}
              </Text>
              {food && <Text style={type.muted}>{`Each portion: ${food.portion}`}</Text>}
              <AmountControl kind={kind} amount={amount} on_change={set_amount} />
            </>
          )}
          <Text style={[type.body, styles.calories]} accessibilityLiveRegion="polite">
            {calorie_input(calories) != null
              ? `${Number(calories).toLocaleString()} calories entered`
              : estimate === null
                ? "Calories unknown"
                : `${at_least ? "At least" : "About"} ${estimate.toLocaleString()} calories`}
          </Text>
          {editing ? (
            <LogInput label="Calories for what you had" value={calories} on_change={set_calories} numeric />
          ) : (
            <LogTextAction label={estimate === null ? "Enter calories (optional)" : "Edit calories"} on_press={() => set_editing(true)} />
          )}
          <CompactLogTime at={at} on_change={set_at} />
        </>
      )}
    </LogSheet>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    result: { paddingVertical: 12, gap: 4, minHeight: 48, borderBottomWidth: 1, borderColor: colors.border },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    calories: { marginTop: 12 },
  });
