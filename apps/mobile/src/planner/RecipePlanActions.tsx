// Premium recipe actions use the version and serving count on screen. The meal plan button stays beside Save;
// the shopping action and its feedback sit with Ingredients.
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import type { Kind, Recipe } from "../recipes/types";
import { Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { ChooseIngredientsSheet } from "./ChooseIngredients";
import { added_message, ingredient_choices, type IngredientChoice } from "./ingredientChoices";
import { day_key, default_meal, type PlanTarget } from "./mealPlan";
import { pantry_keys } from "./pantryInventory";
import { PlanSheet } from "./PlanSheet";
import { shopping_name } from "./shoppingList";

type Props = {
  kind: Kind;
  recipe: Recipe;
  servings: number;
  saved_id: string | null;
  bundled_id?: string;
  /** Made with AI: kept with the planned copy, so it reopens with its reminder to check it. */
  ai?: boolean;
};

/** Returns the meal-plan controls and the shopping action for their places on the recipe screen. */
export function useRecipePlanActions({ kind, recipe, servings, saved_id, bundled_id, ai }: Props): {
  buttons: ReactNode;
  panel: ReactNode;
  /** "Choose ingredients", shown beside the Ingredients heading. */
  shopping_button: ReactNode;
  /** Under the heading: what the button does, what was added, and the picker sheet. */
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
      await plan?.add(target, { kind, recipe, saved_id, bundled_id, servings, ai });
      set_planning(false);
      set_note("Added to your meal plan.");
    } catch (error) {
      set_problem((error as Error).message || "Couldn't add it to your plan. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  // "Choose ingredients": nothing changes on the shopping list until the person confirms in the sheet.
  const adding = useRef(false);
  const opening = useRef(false);
  const [choosing, set_choosing] = useState(false);
  const [choices, set_choices] = useState<IngredientChoice[] | null>(null);
  const [load_problem, set_load_problem] = useState<string | null>(null);
  const [pick_problem, set_pick_problem] = useState<string | null>(null);
  const [shopping_busy, set_shopping_busy] = useState(false);
  const [shopping_result, set_shopping_result] = useState<{ recipe: Recipe; text: string; error?: boolean } | null>(null);
  // The version and servings the sheet was opened for, so a change behind it can't mix two versions' amounts. The ref
  // is read by the async steps; the state draws the sheet.
  const opened_for = useRef<{ recipe: Recipe; servings: number } | null>(null);
  const [sheet_for, set_sheet_for] = useState<{ recipe: Recipe; servings: number } | null>(null);
  // Changes each time the choices arrive, so the sheet starts again from their selection.
  const [choices_round, set_choices_round] = useState(0);

  async function load_choices() {
    const target = opened_for.current;
    if (!target || !shopping) return;
    set_load_problem(null);
    set_choices(null);
    try {
      const [have, list] = await Promise.all([pantry ? pantry.list() : Promise.resolve([]), shopping.list()]);
      if (opened_for.current !== target) return;
      set_choices(ingredient_choices(target.recipe, target.servings, { pantry: pantry_keys(have), list }));
      set_choices_round((n) => n + 1);
    } catch {
      if (opened_for.current === target) set_load_problem("Couldn't check your Pantry and shopping list. Please try again.");
    }
  }

  async function open_choices() {
    if (opening.current || choosing) return;
    opening.current = true;
    set_shopping_result(null);
    try {
      if (!(await require_premium("planner")) || !shopping) return;
      opened_for.current = { recipe, servings };
      set_sheet_for(opened_for.current);
      set_pick_problem(null);
      set_choosing(true);
      await load_choices();
    } catch (error) {
      set_shopping_result({ recipe, text: (error as Error).message || "Couldn't check your plan. Please try again.", error: true });
    } finally {
      opening.current = false;
    }
  }

  function close_choices() {
    if (adding.current) return;
    opened_for.current = null;
    set_sheet_for(null);
    set_choosing(false);
    set_choices(null);
    set_load_problem(null);
    set_pick_problem(null);
  }

  async function add_chosen(chosen: IngredientChoice[]) {
    const target = opened_for.current;
    if (adding.current || !target || !shopping || !chosen.length) return;
    adding.current = true;
    set_shopping_busy(true);
    set_pick_problem(null);
    try {
      const { added, already } = await shopping.add_missing(
        chosen.map((c) => c.ingredient),
        target.recipe.title,
        { servings: target.servings, recipe_servings: target.recipe.servings },
      );
      const left_in_pantry = (choices ?? [])
        .filter((c) => c.status === "pantry" && !chosen.includes(c))
        .map((c) => shopping_name(c.ingredient.item));
      set_shopping_result({ recipe: target.recipe, text: added_message({ added, already, left_in_pantry }) });
      opened_for.current = null;
      set_sheet_for(null);
      set_choosing(false);
      set_choices(null);
    } catch (error) {
      set_pick_problem((error as Error).message || "Couldn't add ingredients. Please try again.");
    } finally {
      adding.current = false;
      set_shopping_busy(false);
    }
  }

  if (!recipe.ingredients.length) return { buttons: null, panel: null, shopping_button: null, shopping_action: null };
  const result = shopping_result?.recipe === recipe ? shopping_result : null;
  const shopping_button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        locked ? "Choose ingredients for your shopping list, part of Premium" : "Choose ingredients for your shopping list"
      }
      accessibilityState={{ disabled: choosing }}
      disabled={choosing}
      hitSlop={6}
      onPress={() => void open_choices()}
      style={({ pressed }) => [styles.choose, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="cart-outline" size={18} color={colors.accentInk} accessible={false} />
      <Text style={styles.chooseText}>Choose ingredients</Text>
      {locked && <Ionicons name="lock-closed" size={11} color={colors.muted} accessible={false} />}
    </Pressable>
  );
  const shopping_action = (
    <View style={{ gap: 6, marginBottom: 8 }}>
      <Text style={styles.noteText}>
        {locked ? "Premium. " : ""}Pick what to add to your shopping list. What your Pantry has starts unticked.
      </Text>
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
      {choosing && sheet_for && (
        <ChooseIngredientsSheet
          key={choices_round}
          title={sheet_for.recipe.title}
          servings={sheet_for.servings}
          choices={choices}
          load_problem={load_problem}
          on_retry={() => void load_choices()}
          problem={pick_problem}
          busy={shopping_busy}
          on_confirm={(chosen) => void add_chosen(chosen)}
          on_cancel={close_choices}
        />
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
  return { buttons, panel, shopping_button, shopping_action };
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: "row", gap: 6 },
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
    choose: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chooseText: { color: colors.text, fontSize: 15, fontWeight: "600" },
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
      style={({ pressed }) => [styles.icon, active && { borderColor: colors.accentInk }, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={name} size={20} color={colors.text} />
      {locked && <Ionicons name="lock-closed" size={10} color={colors.muted} style={styles.lock} accessible={false} />}
    </Pressable>
  );
}
