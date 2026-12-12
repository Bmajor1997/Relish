// Premium recipe actions use the version and serving count on screen. The meal plan button stays beside Save;
// the shopping action and its feedback sit with Ingredients.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import type { Kind, Recipe } from "../recipes/types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { always_on_hand, match_ingredient } from "./ingredientNames";
import { day_key, default_meal, type PlanTarget } from "./mealPlan";
import { pantry_keys } from "./pantryInventory";
import { PlanSheet } from "./PlanSheet";
import { pressed_style } from "../ui/pressed";

type Props = {
  kind: Kind;
  recipe: Recipe;
  servings: number;
  saved_id: string | null;
  bundled_id?: string;
  /** Made with AI: kept with the planned copy, so it reopens with its reminder to check it. */
  ai?: boolean;
  /** The person's own recipe, so the planned copy stays theirs. */
  mine?: boolean;
};

/** Returns the meal-plan controls and the shopping action for their places on the recipe screen. */
export function useRecipePlanActions({ kind, recipe, servings, saved_id, bundled_id, ai, mine }: Props): {
  buttons: ReactNode;
  panel: ReactNode;
  shopping_action: ReactNode;
} {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { plan, shopping, pantry } = useApp();
  const { premium, require_premium } = usePremium();
  const [planning, set_planning] = useState(false);
  const [busy, set_busy] = useState(false);
  const [note, set_note] = useState<string | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const locked = premium === false;

  // A free account sees the paywall; a plan that can't be checked says so, rather than guessing.
  async function premium_only(work: () => Promise<void> | void) {
    set_problem(null);
    set_note(null);
    try {
      if (await require_premium("planner")) await work();
    } catch (error) {
      set_problem((error as Error).message || "Couldn't check your plan. Please try again.");
    }
  }
  async function add_to_plan(target: PlanTarget) {
    set_busy(true);
    set_problem(null);
    try {
      await plan?.add(target, { kind, recipe, saved_id, bundled_id, servings, ai, mine });
      set_planning(false);
      set_note("Added to your meal plan.");
    } catch (error) {
      set_problem((error as Error).message || "Couldn't add it to your plan. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  const adding = useRef(false);
  const [shopping_busy, set_shopping_busy] = useState(false);
  const [shopping_result, set_shopping_result] = useState<{ recipe: Recipe; text: string; error?: boolean } | null>(null);
  async function add_to_list() {
    if (adding.current) return;
    adding.current = true;
    set_shopping_busy(true);
    set_shopping_result(null);
    try {
      if (!shopping) return;
      const have = pantry_keys(premium === true ? ((await pantry?.list()) ?? []) : []);
      const shopping_ingredients = recipe.ingredients.filter(({ item }) => !always_on_hand(item));
      const missing = shopping_ingredients.filter(({ item }) => match_ingredient(item, have).strength !== "have");
      const { added, already } = await shopping.add_missing(missing, recipe.title, { servings, recipe_servings: recipe.servings });
      const messages: string[] = [];
      if (added.length) messages.push(`Added ${added.length} ${added.length === 1 ? "ingredient" : "ingredients"} to your shopping list.`);
      if (already.length) {
        messages.push(
          added.length
            ? "Some ingredients were already on your shopping list. Check their amounts for your servings."
            : "These ingredients are already on your shopping list. Check the amounts for your servings.",
        );
      }
      if (!messages.length) {
        messages.push(
          shopping_ingredients.length > 0 && missing.length === 0
            ? "All shopping ingredients match your Pantry. Check that you have enough."
            : "There are no shopping items to add.",
        );
      }
      set_shopping_result({ recipe, text: messages.join(" ") });
    } catch (error) {
      set_shopping_result({ recipe, text: (error as Error).message || "Couldn't add ingredients. Please try again.", error: true });
    } finally {
      adding.current = false;
      set_shopping_busy(false);
    }
  }

  if (!recipe.ingredients.length) return { buttons: null, panel: null, shopping_action: null };
  const result = shopping_result?.recipe === recipe ? shopping_result : null;
  const shopping_action = (
    <View style={{ gap: 8, marginVertical: 12 }}>
      <Button
        label={premium === true ? "Add missing to shopping list" : "Add ingredients to shopping list"}
        variant="secondary"
        busy={shopping_busy}
        onPress={() => void add_to_list()}
      />
      {premium === true && <Text style={styles.noteText}>Skips ingredients that match your Pantry by name.</Text>}
      {result && (
        <View style={styles.note} accessibilityLiveRegion="polite">
          {result.error ? (
            <Notice tone="error">{result.text}</Notice>
          ) : (
            <>
              <Text style={[styles.noteText, { flex: 1 }]}>{result.text}</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push("/shopping")}>
                <Text style={styles.link}>Open shopping list</Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
  const buttons = (
    <View style={styles.row}>
      <BarIcon
        name="calendar-outline"
        label="Add to meal plan"
        locked={locked}
        busy={busy}
        active={planning}
        on_press={() => (planning ? set_planning(false) : void premium_only(() => set_planning(true)))}
      />
    </View>
  );
  const panel = planning ? (
    <PlanSheet
      inline
      title={recipe.title}
      action="Add to plan"
      initial={{ day: day_key(new Date()), meal: default_meal(kind) }}
      problem={problem}
      busy={busy}
      on_choose={(target) => void add_to_plan(target)}
      on_close={() => {
        set_planning(false);
        set_problem(null);
      }}
    />
  ) : note ? (
    <View style={styles.note} accessibilityLiveRegion="polite">
      <Text style={[styles.noteText, { flex: 1 }]}>{note}</Text>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push("/plan")}>
        <Text style={styles.link}>Open meal plan</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={8} onPress={() => set_note(null)}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
    </View>
  ) : problem ? (
    <Notice tone="error">{problem}</Notice>
  ) : null;
  return { buttons, panel, shopping_action };
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: "row", gap: 8 },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    lock: { position: "absolute", right: 3, bottom: 3 },
    note: { flexDirection: "row", alignItems: "center", gap: 12 },
    noteText: { color: colors.text, fontSize: 14 },
    link: { color: colors.accentInk, fontSize: 14, fontWeight: "700" },
  });

/** One small round button in the recipe's bottom bar, with a lock for a free account. */
function BarIcon({
  name,
  label,
  locked,
  busy,
  active = false,
  on_press,
}: {
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  locked: boolean;
  busy: boolean;
  active?: boolean;
  on_press: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={locked ? `${label}, part of Premium` : label}
      accessibilityState={{ disabled: busy, expanded: active }}
      disabled={busy}
      hitSlop={4}
      onPress={on_press}
      style={({ pressed }) => [styles.icon, active && { borderColor: colors.accentInk }, pressed_style(pressed)]}
    >
      <Ionicons name={name} size={20} color={colors.text} />
      {locked && <Ionicons name="lock-closed" size={10} color={colors.muted} style={styles.lock} accessible={false} />}
    </Pressable>
  );
}
