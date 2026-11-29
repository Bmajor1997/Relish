// Nutrition for one serving of the recipe on screen (Premium), estimated by the server from its ingredients. Shown
// only when asked for, as an estimate, never as medical or allergy advice.
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useApp } from "../AppContext";
import { ApiError } from "../api/client";
import { usePremium } from "../paywall/usePremium";
import type { Nutrition, Recipe } from "./types";
import { Button, Notice, useTheme, useThemedStyles, type Palette } from "../ui/theme";

const ROWS: { key: keyof Omit<Nutrition, "confidence" | "note">; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g", label: "Sugar", unit: "g" },
  { key: "sodium_mg", label: "Sodium", unit: "mg" },
];

export function nutrition_rows(n: Nutrition): { label: string; value: string }[] {
  return ROWS.map(({ key, label, unit }) => ({ label, value: `${Math.round(n[key])}${unit ? ` ${unit}` : ""}` }));
}

/** Give it a key that changes with the recipe, so another recipe or version never shows this one's numbers. */
export function NutritionPanel({ recipe }: { recipe: Recipe }) {
  const { type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const { api } = useApp();
  const { premium, require_premium } = usePremium();
  const [nutrition, set_nutrition] = useState<Nutrition | null>(null);
  const [busy, set_busy] = useState(false);
  const [problem, set_problem] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  async function estimate() {
    if (busy) return;
    set_busy(true);
    set_problem(null);
    try {
      if (!(await require_premium("nutrition"))) return;
      const made = await api.nutrition(recipe);
      if (live.current) set_nutrition(made);
    } catch (error) {
      if (!live.current) return;
      if (error instanceof ApiError && error.needsUpgrade) router.push({ pathname: "/upgrade", params: { reason: "nutrition" } });
      else set_problem(error instanceof ApiError ? error.message : "Couldn't estimate the nutrition. Please try again.");
    } finally {
      if (live.current) set_busy(false);
    }
  }

  if (!recipe.ingredients.length) return null;
  return (
    <View>
      <Text style={type.heading}>Nutrition</Text>
      {nutrition ? (
        <>
          <Text style={type.muted}>{`Estimated for one serving (of ${recipe.servings || 1}).`}</Text>
          <View style={styles.grid} accessibilityRole="summary">
            {nutrition_rows(nutrition).map((row) => (
              <View key={row.label} style={styles.cell} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
                <Text style={styles.value}>{row.value}</Text>
                <Text style={type.muted}>{row.label}</Text>
              </View>
            ))}
          </View>
          <Text style={[type.muted, { marginTop: 6 }]}>
            {[
              nutrition.confidence === "low" ? "A rough estimate: some amounts in the recipe are vague." : "",
              nutrition.note,
              "Brands and portions change the numbers, so use it as a guide, not medical advice.",
            ]
              .filter(Boolean)
              .join(" ")}
          </Text>
        </>
      ) : (
        <>
          <Text style={type.muted}>Calories, protein, carbs, fat, fiber, sugar and sodium for one serving, from the ingredients.</Text>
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
    cell: { minWidth: 92, flexGrow: 1, padding: 10, borderRadius: 12, backgroundColor: colors.surface },
    value: { color: colors.text, fontSize: 18, fontWeight: "700" },
  });
