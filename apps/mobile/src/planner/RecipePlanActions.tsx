// "Add to plan" and "Add to list" on a recipe (Premium), as two small buttons in the recipe's bottom bar beside Save.
// The version on screen, at the servings shown, is what gets planned or shopped for; what the pantry certainly has is
// left off the list. Their day-and-meal picker and messages show just above the bar, in place: a pop-up never appears
// over the recipe screen (see PR #118).
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { usePremium } from "../paywall/usePremium";
import type { Kind, Recipe } from "../recipes/types";
import { Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { match_ingredient } from "./ingredientNames";
import { day_key, default_meal, type PlanTarget } from "./mealPlan";
import { pantry_keys } from "./pantryInventory";
import { PlanSheet } from "./PlanSheet";

type Props = {
  kind: Kind;
  recipe: Recipe;
  servings: number;
  saved_id: string | null;
  bundled_id?: string;
  /** Made with AI: kept with the planned copy, so it reopens with its reminder to check it. */
  ai?: boolean;
};

/** The two buttons for the bottom bar, and the panel (picker or message) to show above it. */
export function useRecipePlanActions({ kind, recipe, servings, saved_id, bundled_id, ai }: Props): {
  buttons: ReactNode;
  panel: ReactNode;
} {
  const { colors } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { plan, shopping, pantry } = useApp();
  const { premium, require_premium } = usePremium();
  const [planning, set_planning] = useState(false);
  const [busy, set_busy] = useState(false);
  const [note, set_note] = useState<{ text: string; open: "/plan" | "/shopping" } | null>(null);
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
      set_note({ text: "Added to your meal plan.", open: "/plan" });
    } catch (error) {
      set_problem((error as Error).message || "Couldn't add it to your plan. Please try again.");
    } finally {
      set_busy(false);
    }
  }
  // Set at once, so a quick second tap can't add the recipe twice.
  const adding = useRef(false);
  const add_to_list = () =>
    premium_only(async () => {
      if (!shopping || adding.current) return;
      adding.current = true;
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
        adding.current = false;
        set_busy(false);
      }
    });

  // A written version with no ingredient list has nothing to plan or shop for.
  if (!recipe.ingredients.length) return { buttons: null, panel: null };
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
      <BarIcon name="cart-outline" label="Add to shopping list" locked={locked} busy={busy} on_press={() => void add_to_list()} />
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
      <Text style={[styles.noteText, { flex: 1 }]}>{note.text}</Text>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push(note.open)}>
        <Text style={styles.link}>{note.open === "/plan" ? "Open plan" : "Open list"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={8} onPress={() => set_note(null)}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
    </View>
  ) : problem ? (
    <Notice tone="error">{problem}</Notice>
  ) : null;
  return { buttons, panel };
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
