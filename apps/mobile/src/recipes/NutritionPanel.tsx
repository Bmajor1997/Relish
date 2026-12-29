import { ReportRecipe } from "../recipes/ReportRecipe";
// Nutrition for one serving of the recipe on screen. A bundled meal or drink shows the catalog build's numbers (USDA data for
// its ingredients as written; see nutrition.ts) straight away, for everyone. Any other recipe can ask for the Premium
// AI estimate, which is labelled as one and never used for the Healthy choice or Veggie-packed badges. Never medical or allergy advice.
import { router } from "expo-router";
import { type ComponentRef, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { usePremium } from "../paywall/usePremium";
import { built_facts, nutrient_rows, NUTRITION_SOURCE, type BuiltFacts } from "./nutrition";
import type { Kind, Nutrition, Recipe } from "./types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";
import { useHealthSettings } from "../health/useHealth";

/** Shown first, for every recipe: what most people look for. The rest opens with "See all nutrition facts". */
export const MAIN_NUTRIENTS: readonly string[] = ["calories", "protein_g", "carbs_g", "fat_g"];

type Row = { key: string; label: string; value: string };

/**
 * The nutrition numbers as tiles: calories, protein, carbs and fat, then a button that shows the rest (saturated fat,
 * fiber, sugar, sodium). Used on the recipe page and in the Portion log so every recipe shows them the same way.
 */
export function NutrientGrid({ rows: every }: { rows: readonly Row[] }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [all, set_all] = useState(false);
  // "Show calories" off (Settings) hides the calories tile everywhere this grid is used.
  const { show_calories } = useHealthSettings();
  const rows = show_calories ? every : every.filter((row) => row.key !== "calories");
  const main = rows.filter((row) => MAIN_NUTRIENTS.includes(row.key));
  const more = rows.filter((row) => !MAIN_NUTRIENTS.includes(row.key));
  const tile = (row: Row) => (
    <View
      key={row.key}
      style={styles.cell}
      accessible
      accessibilityLabel={`${row.label}: ${row.value.endsWith("+") ? `at least ${row.value.slice(0, -1)}` : row.value}`}
    >
      <Text style={styles.value}>{row.value}</Text>
      <Text style={type.muted}>{row.label}</Text>
    </View>
  );
  return (
    <>
      <View style={styles.grid} accessibilityRole="summary">
        {main.map(tile)}
      </View>
      {more.length > 0 && (
        <>
          {all && (
            <View style={styles.grid} testID="more-nutrition">
              {more.map(tile)}
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={all ? "Hide other nutrition facts" : "See all nutrition facts"}
            accessibilityState={{ expanded: all }}
            onPress={() => set_all(!all)}
            style={{ paddingVertical: 8, minHeight: 44, justifyContent: "center" }}
          >
            <Text style={styles.link}>
              {all ? "Hide other nutrition facts" : `See all nutrition facts (${more.map((row) => row.label.toLowerCase()).join(", ")})`}
            </Text>
          </Pressable>
        </>
      )}
    </>
  );
}

const ROWS: { key: keyof Omit<Nutrition, "confidence" | "note">; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g", label: "Sugar", unit: "g" },
  { key: "sodium_mg", label: "Sodium", unit: "mg" },
];

export function nutrition_rows(n: Nutrition): Row[] {
  return ROWS.map(({ key, label, unit }) => ({ key, label, value: `${Math.round(n[key])}${unit ? ` ${unit}` : ""}` }));
}

/** The basis line: per serving, and why it doesn't change when the batch does. */
export function per_serving_basis(servings: number): string {
  const n = Math.max(1, servings || 1);
  return `Per serving. The recipe makes ${n} ${n === 1 ? "serving" : "servings"}; changing the servings scales the ingredients, not these numbers.`;
}

/** Give it a key that changes with the recipe, so another recipe or version never shows this one's numbers. */
type HeadingRef = RefObject<ComponentRef<typeof Text> | null>;

export function NutritionPanel({
  recipe,
  kind = "meal",
  on_estimate,
  summary,
  heading_ref,
}: {
  recipe: Recipe;
  /** Meal or drink. Both use the build's numbers when the recipe has them (a drink's ounces are fluid ounces). */
  kind?: Kind;
  on_estimate?: (calories: number) => void;
  /** Shown right under the Nutrition heading: the recipe's badges and a drink's standard drinks. */
  summary?: ReactNode;
  /** The heading, so the recipe page's glance line can move a screen reader's focus to it. */
  heading_ref?: HeadingRef;
}) {
  const facts = built_facts(recipe);
  if (facts?.nutrition) return <BuiltNutrition facts={facts} summary={summary} heading_ref={heading_ref} />;
  return <EstimatedNutrition kind={kind} recipe={recipe} on_estimate={on_estimate} summary={summary} heading_ref={heading_ref} />;
}

function BuiltNutrition({ facts, summary, heading_ref }: { facts: BuiltFacts; summary?: ReactNode; heading_ref?: HeadingRef }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const [open, set_open] = useState(false);
  const n = facts.nutrition!;
  const rows = nutrient_rows(n.per_serving, n.at_least);
  return (
    <View testID="built-nutrition">
      <Text ref={heading_ref} style={type.heading} accessibilityRole="header" accessible>
        Nutrition
      </Text>
      {summary}
      <Text style={type.muted}>{per_serving_basis(facts.servings)}</Text>
      <NutrientGrid rows={rows} />
      {n.at_least.length > 0 && (
        <Text style={[type.muted, { marginTop: 8 }]}>{"+ means at least: salt to taste or oil soaked up in frying isn't counted."}</Text>
      )}
      {n.left_out.length > 0 && <Text style={[type.muted, { marginTop: 8 }]}>{`Not counted: ${n.left_out.join("; ")}.`}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? "Hide how it's worked out" : "How it's worked out"}
        accessibilityState={{ expanded: open }}
        onPress={() => set_open(!open)}
        style={{ paddingVertical: 8 }}
      >
        <Text style={styles.link}>{open ? "Hide how it's worked out" : "How it's worked out"}</Text>
      </Pressable>
      {open && (
        <View testID="nutrition-notes">
          <Text style={type.muted}>{NUTRITION_SOURCE}</Text>
          <Text style={type.muted}>
            {
              "Amounts are converted to edible grams with USDA's household weights. Cooking losses aren't counted. Brands and portions change the numbers, so use it as a guide, not medical advice."
            }
          </Text>
          {n.notes.map((note) => (
            <Text key={note} style={type.muted}>{`• ${note}`}</Text>
          ))}
        </View>
      )}
    </View>
  );
}

function EstimatedNutrition({
  kind,
  recipe,
  on_estimate,
  summary,
  heading_ref,
}: {
  kind: Kind;
  recipe: Recipe;
  on_estimate?: (calories: number) => void;
  summary?: ReactNode;
  heading_ref?: HeadingRef;
}) {
  const { type } = useTheme();
  const { show_calories } = useHealthSettings();
  const { api } = useApp();
  const { premium, require_premium } = usePremium();
  const [nutrition, set_nutrition] = useState<Nutrition | null>(null);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  async function estimate() {
    if (busy) return;
    set_busy(true);
    set_problem(null);
    try {
      if (!(await require_premium("nutrition"))) return;
      const made = await api.nutrition(recipe);
      if (live.current) {
        set_nutrition(made);
        on_estimate?.(Math.round(made.calories));
      }
    } catch (error) {
      if (!live.current) return;
      if (error instanceof ApiError && error.needsUpgrade) router.push({ pathname: "/upgrade", params: { reason: "nutrition" } });
      else set_problem(error instanceof ApiError ? error.message : "Couldn't estimate the nutrition. Please try again.");
    } finally {
      if (live.current) set_busy(false);
    }
  }

  if (!recipe.ingredients.length) return summary ? <View>{summary}</View> : null;
  return (
    <View>
      <Text ref={heading_ref} style={type.heading} accessibilityRole="header" accessible>
        Nutrition
      </Text>
      {summary}
      {nutrition ? (
        <>
          <Text style={type.muted}>{`AI estimate for one serving (of ${recipe.servings || 1}), not checked against a food database.`}</Text>
          <NutrientGrid rows={nutrition_rows(nutrition)} />
          <Text style={[type.muted, { marginTop: 8 }]}>
            {[
              nutrition.confidence === "low" ? "A rough estimate: some amounts in the recipe are vague." : "",
              nutrition.note,
              "Brands and portions change the numbers, so use it as a guide, not medical advice.",
            ]
              .filter(Boolean)
              .join(" ")}
          </Text>
          <ReportRecipe
            dish="Nutrition estimate"
            kind={kind}
            recipe={recipe}
            servings={recipe.servings || 1}
            result={JSON.stringify(nutrition)}
          />
        </>
      ) : (
        <>
          <Text style={type.muted}>
            {`An AI estimate of ${show_calories ? "calories, " : ""}protein, carbs, fat, fiber, sugar and sodium for one serving, from the ingredients.`}
          </Text>
          <Button
            label={premium === false ? "Estimate nutrition (Premium)" : "Estimate nutrition"}
            variant="secondary"
            busy={busy}
            onPress={() => void estimate()}
          />
        </>
      )}
      {problem && <Notice tone="error">{problem}</Notice>}
    </View>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
    // Two tiles to a row (2 by 2 for the main four and for the rest), so none is left alone at full width.
    cell: { flexBasis: "40%", flexGrow: 1, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
    value: { color: colors.text, fontSize: 18, fontWeight: "700" },
    link: { color: colors.text, fontWeight: "600", textDecorationLine: "underline" },
  });
