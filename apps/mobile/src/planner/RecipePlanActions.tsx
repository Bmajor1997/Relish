// "Add to plan" and "Add to shopping list" on a recipe (Premium). The version on screen, at the servings shown, is
// what gets planned or shopped for; what the pantry certainly has is left off the list.
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import type { Kind, Recipe } from "../recipes/types";
import { Button, Notice } from "../ui/theme";
import { match_ingredient } from "./ingredientNames";
import { day_key, default_meal, type PlanTarget } from "./mealPlan";
import { pantry_keys } from "./pantryInventory";
import { PlanSheet } from "./PlanSheet";

export function RecipePlanActions({
  kind,
  recipe,
  servings,
  saved_id,
  bundled_id,
  ai,
}: {
  kind: Kind;
  recipe: Recipe;
  servings: number;
  saved_id: string | null;
  bundled_id?: string;
  /** Made with AI: kept with the planned copy, so it reopens with its reminder to check it. */
  ai?: boolean;
}) {
  const { plan, shopping, pantry } = useApp();
  const { premium, require_premium } = usePremium();
  const [planning, set_planning] = useState(false);
  const [busy, set_busy] = useState(false);
  const [note, set_note] = useState<{ text: string; open: "/plan" | "/shopping" } | null>(null);
  const [problem, set_problem] = useState<string | null>(null);
  const tag = premium === false ? " (Premium)" : "";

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
      await plan?.add(target, { kind, recipe, saved_id, bundled_id, servings, ai });
      set_planning(false);
      set_note({ text: "Added to your meal plan.", open: "/plan" });
    } catch (error) {
      set_problem((error as Error).message || "Couldn't add it to your plan. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  const add_to_list = () =>
    premium_only(async () => {
      if (!shopping) return;
      set_busy(true);
      try {
        const have = pantry_keys((await pantry?.list()) ?? []);
        const { skipped } = await shopping.add_recipes([{ recipe, servings }], {
          skip: (item) => match_ingredient(item, have).strength === "have",
        });
        set_note({
          text: skipped.length
            ? `Added to your shopping list. Left out what your pantry has: ${skipped.join(", ")}.`
            : "Added to your shopping list.",
          open: "/shopping",
        });
      } finally {
        set_busy(false);
      }
    });

  if (!recipe.ingredients.length) return null;
  return (
    <View>
      <Button
        label={`Add to meal plan${tag}`}
        variant="secondary"
        disabled={busy}
        onPress={() => void premium_only(() => set_planning(true))}
      />
      <Button label={`Add to shopping list${tag}`} variant="secondary" busy={busy && !planning} onPress={() => void add_to_list()} />
      {note && (
        <>
          <Notice>{note.text}</Notice>
          <Button
            label={note.open === "/plan" ? "Open meal plan" : "Open shopping list"}
            variant="secondary"
            onPress={() => router.push(note.open)}
          />
        </>
      )}
      {problem && !planning && <Notice tone="error">{problem}</Notice>}
      {planning && (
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
      )}
    </View>
  );
}
