// The "Lighter" recipe version is offered only when it really is lighter, by the same build numbers as the regular
// recipe, and its comparison line says what changed in plain numbers.
import type { NutrientValues } from "../recipes/nutrition";
import { LIGHTER_MAX_PROTEIN_DROP, LIGHTER_MIN_CALORIE_CUT, LIGHTER_MIN_SAT_FAT_OR_SUGAR_CUT } from "./rules";

const cut = (before: number | null, after: number | null): number | null =>
  before === null || after === null || before <= 0 ? null : (before - after) / before;

/**
 * At least 15% fewer calories per serving, or at least 30% less saturated fat or sugar, without losing more than 20%
 * of the protein. Unknown numbers never count as lighter.
 */
export function is_meaningfully_lighter(regular: NutrientValues, lighter: NutrientValues): boolean {
  const calories = cut(regular.calories, lighter.calories);
  const sat_fat = cut(regular.saturated_fat_g, lighter.saturated_fat_g);
  const sugar = cut(regular.sugar_g, lighter.sugar_g);
  const lighter_enough =
    (calories !== null && calories >= LIGHTER_MIN_CALORIE_CUT) ||
    (sat_fat !== null && sat_fat >= LIGHTER_MIN_SAT_FAT_OR_SUGAR_CUT) ||
    (sugar !== null && sugar >= LIGHTER_MIN_SAT_FAT_OR_SUGAR_CUT);
  if (!lighter_enough) return false;
  if (regular.protein_g === null || lighter.protein_g === null) return false;
  const protein_drop = cut(regular.protein_g, lighter.protein_g) ?? 0;
  return protein_drop <= LIGHTER_MAX_PROTEIN_DROP;
}

/**
 * "Lighter: 420 calories (was 610) · 3 g more fiber". With calories hidden it leads with saturated fat or sugar
 * instead: "Lighter: 6 g less saturated fat · 3 g more fiber".
 */
export function lighter_comparison(regular: NutrientValues, lighter: NutrientValues, show_calories = true): string {
  const parts = lighter_parts(regular, lighter, show_calories, "calories");
  return parts.length ? `Lighter: ${parts.join(" · ")}` : "Lighter";
}

/** The "Want it lighter?" row's detail: "420 cal (was 610) · 3 g more fiber" (or "calories" to be read aloud). */
export function lighter_detail(
  regular: NutrientValues,
  lighter: NutrientValues,
  show_calories = true,
  unit: "cal" | "calories" = "cal",
): string {
  return lighter_parts(regular, lighter, show_calories, unit).join(" · ");
}

function lighter_parts(regular: NutrientValues, lighter: NutrientValues, show_calories: boolean, unit: "cal" | "calories"): string[] {
  const parts: string[] = [];
  const less = (key: "saturated_fat_g" | "sugar_g", name: string) => {
    const a = regular[key];
    const b = lighter[key];
    if (a !== null && b !== null && Math.round(a - b) >= 1) parts.push(`${Math.round(a - b)} g less ${name}`);
  };
  if (show_calories && regular.calories !== null && lighter.calories !== null)
    parts.push(`${Math.round(lighter.calories)} ${unit} (was ${Math.round(regular.calories)})`);
  else {
    less("saturated_fat_g", "saturated fat");
    less("sugar_g", "sugar");
  }
  const fiber = regular.fiber_g !== null && lighter.fiber_g !== null ? Math.round(lighter.fiber_g - regular.fiber_g) : 0;
  if (fiber >= 1) parts.push(`${fiber} g more fiber`);
  const protein = regular.protein_g !== null && lighter.protein_g !== null ? Math.round(lighter.protein_g - regular.protein_g) : 0;
  if (protein >= 1) parts.push(`${protein} g more protein`);
  return parts;
}
