// "Healthy choice": a meal that earns at least two of the meal badges and isn't heavy in saturated fat or sodium.
// Every number is in rules.ts. Drinks never get it, and a meal whose numbers aren't known doesn't either.
import { known, type HealthFacts } from "./facts";
import {
  FIBER_RICH_MIN_G,
  HEALTHY_CHOICE_MAX_SAT_FAT_G,
  HEALTHY_CHOICE_MAX_SODIUM_MG,
  HEALTHY_CHOICE_MIN_BADGES,
  HIGH_PROTEIN_MIN_G,
  UNDER_CALORIES_MAX,
  VEGGIE_PACKED_MIN_G,
} from "./rules";

/** About a cup of vegetables a serving, or a dish made mostly of plants by weight (vegetableForward.ts). */
export const is_veggie_packed = (facts: HealthFacts): boolean =>
  facts.kind === "meal" && (facts.plant_forward || (facts.veg_g !== null && facts.veg_g >= VEGGIE_PACKED_MIN_G));

/**
 * The meal badges a recipe earns, whatever "Show calories" says: High protein, Fiber-rich, Under 500 calories and
 * Veggie-packed. A minimum still proves a floor ("at least 30 g protein"), never a ceiling.
 */
export function meal_badge_count(facts: HealthFacts): number {
  if (facts.kind !== "meal") return 0;
  const calories = known(facts, "calories");
  return [
    (known(facts, "protein_g", true) ?? 0) >= HIGH_PROTEIN_MIN_G,
    (known(facts, "fiber_g", true) ?? 0) >= FIBER_RICH_MIN_G,
    calories !== null && calories < UNDER_CALORIES_MAX,
    is_veggie_packed(facts),
  ].filter(Boolean).length;
}

/** Not heavy: saturated fat and sodium both known and at most about half their Daily Values. */
function not_heavy(facts: HealthFacts): boolean {
  const sat_fat = known(facts, "saturated_fat_g");
  const sodium = known(facts, "sodium_mg");
  return sat_fat !== null && sodium !== null && sat_fat <= HEALTHY_CHOICE_MAX_SAT_FAT_G && sodium <= HEALTHY_CHOICE_MAX_SODIUM_MG;
}

export function is_healthy_choice(facts: HealthFacts): boolean {
  return facts.kind === "meal" && meal_badge_count(facts) >= HEALTHY_CHOICE_MIN_BADGES && not_heavy(facts);
}
