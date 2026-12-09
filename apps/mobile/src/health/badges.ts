// Factual badges: short, plain statements about a recipe's own numbers. Worked out only when the numbers they need
// are known; a recipe that doesn't meet one simply has no badge, never a "bad" one. The words are in copy.ts.
import { ALCOHOL_FREE, FIBER_RICH, HEALTHY_CHOICE, HIGH_PROTEIN, LOW_SUGAR, UNDER_CALORIES, VEGGIE_PACKED } from "./copy";
import { known, type HealthFacts } from "./facts";
import type { HealthGoal } from "./goals";
import { is_healthy_choice, is_veggie_packed } from "./healthyChoice";
import {
  FIBER_RICH_MIN_G,
  GRID_CARD_BADGE_LIMIT,
  HEALTHY_CHOICE_MAX_SAT_FAT_G,
  HEALTHY_CHOICE_MAX_SODIUM_MG,
  HIGH_PROTEIN_MIN_G,
  LOW_SUGAR_DRINK_MAX_G,
  UNDER_CALORIES_MAX,
  VEGGIE_PACKED_MIN_G,
} from "./rules";

export const BADGES = ["healthy-choice", "high-protein", "fiber-rich", "under-500", "veggie-packed", "low-sugar", "alcohol-free"] as const;
export type Badge = (typeof BADGES)[number];

/** Read aloud as these words; never shown as a color or icon alone. */
export const BADGE_LABELS: Record<Badge, string> = {
  "healthy-choice": HEALTHY_CHOICE,
  "high-protein": HIGH_PROTEIN,
  "fiber-rich": FIBER_RICH,
  "under-500": UNDER_CALORIES,
  "veggie-packed": VEGGIE_PACKED,
  "low-sugar": LOW_SUGAR,
  "alcohol-free": ALCOHOL_FREE,
};

/** What each badge means, for the recipe page. */
export const BADGE_MEANINGS: Record<Badge, string> = {
  "healthy-choice": `At least two of High protein, Fiber-rich, Under ${UNDER_CALORIES_MAX} calories and Veggie-packed, with ${HEALTHY_CHOICE_MAX_SAT_FAT_G} g of saturated fat or less and ${HEALTHY_CHOICE_MAX_SODIUM_MG} mg of sodium or less a serving.`,
  "high-protein": `At least ${HIGH_PROTEIN_MIN_G} g of protein a serving.`,
  "fiber-rich": `At least ${FIBER_RICH_MIN_G} g of fiber a serving.`,
  "under-500": `Under ${UNDER_CALORIES_MAX} calories a serving.`,
  "veggie-packed": `About ${VEGGIE_PACKED_MIN_G} g of vegetables or more a serving, or a dish made mostly of vegetables, beans, fruit and whole grains.`,
  "low-sugar": `${LOW_SUGAR_DRINK_MAX_G} g of sugar or less a drink.`,
  "alcohol-free": "No alcohol.",
};

/** The badges that match each goal, so a card can show the one a person cares about. */
const GOAL_BADGES: Record<HealthGoal, Badge[]> = {
  "more-vegetables": ["veggie-packed", "fiber-rich"],
  "more-protein": ["high-protein"],
  "less-sugar": ["low-sugar"],
  "fewer-drinks": ["alcohol-free"],
  "quick-cooking": [],
};

/**
 * Every badge a recipe earns, in list order: Healthy choice first for a meal that earns it. The Under 500 calories
 * badge is left out when calories are hidden (Healthy choice still counts it, without showing a number).
 */
export function recipe_badges(facts: HealthFacts, show_calories = true): Badge[] {
  const out: Badge[] = [];
  const meal = facts.kind === "meal";
  if (is_healthy_choice(facts)) out.push("healthy-choice");
  // A minimum still proves a floor ("at least 30 g protein"), but never a ceiling.
  if (meal && (known(facts, "protein_g", true) ?? 0) >= HIGH_PROTEIN_MIN_G) out.push("high-protein");
  if ((known(facts, "fiber_g", true) ?? 0) >= FIBER_RICH_MIN_G) out.push("fiber-rich");
  const calories = known(facts, "calories");
  if (meal && show_calories && calories !== null && calories < UNDER_CALORIES_MAX) out.push("under-500");
  if (is_veggie_packed(facts)) out.push("veggie-packed");
  if (!meal) {
    const sugar = known(facts, "sugar_g");
    if (sugar !== null && sugar <= LOW_SUGAR_DRINK_MAX_G) out.push("low-sugar");
    if (!facts.alcoholic) out.push("alcohol-free");
  }
  return out;
}

/**
 * The badges for a card, less is more: "Healthy choice" for a meal that earns it and "Alcohol-free" for a drink without
 * alcohol come first, then the badges that match the person's goals, in their order. Nothing else. A card in a row
 * shows one; a card in a grid ("See all", search, Saved) shows up to two.
 */
export function card_badges(badges: readonly Badge[], goals: readonly HealthGoal[], limit = GRID_CARD_BADGE_LIMIT): Badge[] {
  const lead: Badge[] = badges.filter((b) => b === "healthy-choice" || b === "alcohol-free");
  const wanted = goals.flatMap((g) => GOAL_BADGES[g]).filter((b, i, all) => all.indexOf(b) === i);
  const matched = wanted.filter((b) => badges.includes(b) && !lead.includes(b));
  return [...lead, ...matched].slice(0, limit);
}
