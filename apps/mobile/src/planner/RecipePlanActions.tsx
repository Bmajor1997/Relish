// Premium recipe actions use the version and serving count on screen. "Plan" and "Shop" sit in the recipe's action row
// (Log it · Plan · Shop · Share); "Add missing to list" also sits beside the Ingredients heading. What happened is said
// next to whichever was tapped.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import type { Kind, Recipe } from "../recipes/types";
import { Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { IconAction } from "../ui/IconAction";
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
  /** Its second check didn't finish: kept with the planned copy too. */
  unchecked?: boolean;
  /** The person's own recipe, so the planned copy stays theirs. */
  mine?: boolean;
};

type Where = "row" | "ingredients";

/** Returns the meal-plan and shopping controls for their places on the recipe screen. */
export function useRecipePlanActions({ kind, recipe, servings, saved_id, bundled_id, ai, unchecked, mine }: Props): {
  /** "Plan" for the action row. */
  plan_action: ReactNode;
  /** "Shop" for the action row: adds the missing ingredients. */
  shop_action: ReactNode;
  /** The small "Add missing to list" link beside the Ingredients heading: the same as Shop. */
  shopping_link: ReactNode;
  /** What adding to the list did, under the control that was tapped. */
  shopping_note: (where: Where) => ReactNode;
  /** The inline "Add to plan" chooser and its messages, in the bottom bar. */
  panel: ReactNode;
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
      set_problem((error as Error).message || "Couldn't check your Premium status. Check your connection and try again.");
    }
  }
  async function add_to_plan(target: PlanTarget) {
    set_busy(true);
    set_problem(null);
    try {
      await plan?.add(target, { kind, recipe, saved_id, bundled_id, servings, ai, unchecked, mine });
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
  const [shopping_result, set_shopping_result] = useState<{ recipe: Recipe; text: string; error?: boolean; where: Where } | null>(null);
  // What these messages say can change on another screen (the list cleared, the recipe edited), so they go when the
  // person leaves the recipe.
  useFocusEffect(
    useCallback(
      () => () => {
        set_note(null);
        set_problem(null);
        set_shopping_result(null);
      },
      [],
    ),
  );
  async function add_to_list(where: Where) {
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
      set_shopping_result({ recipe, text: messages.join(" "), where });
    } catch (error) {
      set_shopping_result({ recipe, text: (error as Error).message || "Couldn't add ingredients. Please try again.", error: true, where });
    } finally {
      adding.current = false;
      set_shopping_busy(false);
    }
  }

  if (!recipe.ingredients.length)
    return { plan_action: null, shop_action: null, shopping_link: null, shopping_note: () => null, panel: null };
  const result = shopping_result?.recipe === recipe ? shopping_result : null;
  const shop_hint =
    premium === true
      ? "Adds the missing ingredients to your shopping list, leaving out what matches your Pantry"
      : "Adds the ingredients to your shopping list";
  const shop_action = (
    <IconAction icon="cart-outline" word="Shop" hint={shop_hint} busy={shopping_busy} stretch on_press={() => void add_to_list("row")} />
  );
  const shopping_link = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add missing to list"
      accessibilityHint={shop_hint}
      accessibilityState={{ disabled: shopping_busy, busy: shopping_busy }}
      disabled={shopping_busy}
      onPress={() => void add_to_list("ingredients")}
      hitSlop={4}
      style={({ pressed }) => [styles.linkButton, pressed_style(pressed)]}
    >
      <Text style={styles.linkText}>Add missing to list</Text>
    </Pressable>
  );
  const shopping_note = (where: Where) =>
    result && result.where === where ? (
      <View style={styles.note} accessibilityLiveRegion="polite">
        {result.error ? (
          <Notice tone="error">{result.text}</Notice>
        ) : (
          <>
            <Text style={[styles.noteText, { flex: 1 }]}>{result.text}</Text>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push("/shopping")} style={styles.linkButton}>
              <Text style={styles.linkText}>Open shopping list</Text>
            </Pressable>
          </>
        )}
      </View>
    ) : null;
  const plan_action = (
    <IconAction
      icon="calendar-outline"
      word="Plan"
      accessibility_label={locked ? "Plan, part of Premium" : "Plan"}
      hint="Adds this recipe to your meal plan"
      busy={busy}
      stretch
      on_press={() => (planning ? set_planning(false) : void premium_only(() => set_planning(true)))}
    />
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
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push("/plan")} style={styles.linkButton}>
        <Text style={styles.linkText}>Open meal plan</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={8} onPress={() => set_note(null)}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
    </View>
  ) : problem ? (
    <Notice tone="error">{problem}</Notice>
  ) : null;
  return { plan_action, shop_action, shopping_link, shopping_note, panel };
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    note: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginVertical: 8 },
    noteText: { color: colors.text, fontSize: 14 },
    // A neutral link (the accent stays for the one primary button): normal text, underlined.
    linkButton: { minHeight: 44, justifyContent: "center" },
    linkText: { color: colors.text, fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  });
