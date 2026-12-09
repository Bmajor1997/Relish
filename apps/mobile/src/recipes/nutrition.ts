// Nutrition and Plant-packed quantities worked out during the catalog build (scripts/build_nutrition.py) from USDA
// SR Legacy and FoodData Central data and checked-in ingredient mappings. No AI and no internet: the numbers ship inside the app.
//
// Each entry is found by the recipe's fingerprint: its servings and every ingredient line exactly as written. A
// vegetarian or vegan version, a personal copy someone edited, or a recipe from the server has a different fingerprint,
// so it never shows numbers worked out for other ingredients (it gets none, or the Premium AI estimate on request).
import built from "./collectionNutrition.json";
import type { Ingredient } from "./types";

export const NUTRIENT_KEYS = ["calories", "protein_g", "carbs_g", "fat_g", "saturated_fat_g", "fiber_g", "sugar_g", "sodium_mg"] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
/** Per serving. null means unknown (USDA has no value for an ingredient that matters), never zero. */
export type NutrientValues = Record<NutrientKey, number | null>;

export type PlantMeasure =
  | {
      qualifying_g: number;
      dish_g: number;
      share: number;
      per_serving_g: number;
      plants: number;
      /** Vegetables on their own (not beans, fruit or grains), per serving, for Veggie-packed. */
      veg_per_serving_g?: number;
      /** Whole fruit on its own, per serving, for the log's fruit and veg servings. */
      fruit_per_serving_g?: number;
    }
  | { unknown: string };

export type BuiltFacts = {
  servings: number;
  plant: PlantMeasure;
  nutrition?: {
    per_serving: NutrientValues;
    /** Values that are minimums: something unmeasured (salt to taste, frying oil) would add to them. */
    at_least: NutrientKey[];
    /** Garnishes, optional extras and sides "for serving" that aren't counted. */
    left_out: string[];
    /** The assumptions behind the numbers (brand-dependent sodium, which option of "A or B" was used, mixtures). */
    notes: string[];
  };
};

/** Where the numbers come from, shown with them. */
export const NUTRITION_SOURCE = "Worked out from USDA FoodData Central values for the ingredients as written.";

/**
 * FNV-1a over the servings and the ingredient lines, as scripts/nutrition_rules.py `fingerprint` writes it. Any change
 * to an amount, unit, item or the yield gives a different key.
 */
export function recipe_fingerprint(recipe: { servings: number; ingredients: Pick<Ingredient, "amount" | "unit" | "item">[] }): string {
  const text = `${recipe.servings}\n${recipe.ingredients.map((i) => `${i.amount}|${i.unit}|${i.item}`).join("\n")}`;
  let hash = 0x811c9dc5;
  for (const ch of text) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16).padStart(8, "0")}${recipe.ingredients.length.toString(16).padStart(2, "0")}`;
}

const facts = built as unknown as Record<string, BuiltFacts>;

/** The build's numbers for exactly this recipe (same servings and ingredient lines), or null. */
export function built_facts(recipe: { servings: number; ingredients: Pick<Ingredient, "amount" | "unit" | "item">[] }): BuiltFacts | null {
  const found = facts[recipe_fingerprint(recipe)];
  return found && found.servings === recipe.servings ? found : null;
}

/** Nutrition for `amount` servings, from per-serving values; unknown stays unknown. */
export function scale_nutrients(per_serving: NutrientValues, amount: number): NutrientValues {
  const out = {} as NutrientValues;
  for (const key of NUTRIENT_KEYS) {
    const v = per_serving[key];
    out[key] = v === null || v === undefined ? null : Math.round(v * amount * 10) / 10;
  }
  return out;
}

const LABELS: Record<NutrientKey, { label: string; unit: string }> = {
  calories: { label: "Calories", unit: "" },
  protein_g: { label: "Protein", unit: "g" },
  carbs_g: { label: "Carbs", unit: "g" },
  fat_g: { label: "Fat", unit: "g" },
  saturated_fat_g: { label: "Saturated fat", unit: "g" },
  fiber_g: { label: "Fiber", unit: "g" },
  sugar_g: { label: "Sugar", unit: "g" },
  sodium_mg: { label: "Sodium", unit: "mg" },
};

/** Rows for display: "Sodium: at least 640 mg", "Sugar: not known". */
export function nutrient_rows(
  values: NutrientValues,
  at_least: readonly NutrientKey[] = [],
): { key: NutrientKey; label: string; value: string }[] {
  return NUTRIENT_KEYS.map((key) => {
    const { label, unit } = LABELS[key];
    const v = values[key];
    if (v === null || v === undefined) return { key, label, value: "Not known" };
    const rounded =
      key === "calories" || key === "sodium_mg" ? Math.round(v) : Math.round(v * 10) / 10 >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
    const text = `${rounded}${unit ? ` ${unit}` : ""}`;
    return { key, label, value: at_least.includes(key) ? `${text}+` : text };
  });
}
