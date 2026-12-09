// Factual badges: short, plain statements about a recipe's own numbers. Worked out only when the numbers they need
// are known; a recipe that doesn't meet one simply has no badge, never a "bad" one.
import { known, type HealthFacts } from "./facts";
import type { HealthGoal } from "./goals";
import {
  CARD_BADGE_LIMIT,
  FIBER_RICH_MIN_G,
  HIGH_PROTEIN_MIN_G,
  LOW_SUGAR_DRINK_MAX_G,
  UNDER_CALORIES_MAX,
  VEGGIE_PACKED_MIN_G,
} from "./rules";

export const BADGES = ["high-protein", "fiber-rich", "under-500", "veggie-packed", "low-sugar", "alcohol-free"] as const;
export type Badge = (typeof BADGES)[number];

/** Read aloud as these words; never shown as a color or icon alone. */
export const BADGE_LABELS: Record<Badge, string> = {
  "high-protein": "High protein",
  "fiber-rich": "Fiber-rich",
  "under-500": `Under ${UNDER_CALORIES_MAX} calories`,
  "veggie-packed": "Veggie-packed",
  "low-sugar": "Low sugar",
  "alcohol-free": "Alcohol-free",
};

/** What each badge means, for the recipe page. */
export const BADGE_MEANINGS: Record<Badge, string> = {
  "high-protein": `At least ${HIGH_PROTEIN_MIN_G} g of protein a serving.`,
  "fiber-rich": `At least ${FIBER_RICH_MIN_G} g of fiber a serving.`,
  "under-500": `Under ${UNDER_CALORIES_MAX} calories a serving.`,
  "veggie-packed": `About ${VEGGIE_PACKED_MIN_G} g of vegetables or more a serving.`,
  "low-sugar": `${LOW_SUGAR_DRINK_MAX_G} g of sugar or less a drink.`,
  "alcohol-free": "No alcohol.",
};

/** The badge that matches each goal, so a person's goals come first on a card. */
const GOAL_BADGES: Record<HealthGoal, Badge[]> = {
  "more-vegetables": ["veggie-packed", "fiber-rich"],
  "more-protein": ["high-protein"],
  "less-sugar": ["low-sugar"],
  "fewer-drinks": ["alcohol-free"],
  "quick-cooking": [],
};

/** Every badge a recipe earns, in list order. Calorie badges are left out when calories are hidden. */
export function recipe_badges(facts: HealthFacts, show_calories = true): Badge[] {
  const out: Badge[] = [];
  const meal = facts.kind === "meal";
  // A minimum still proves a floor ("at least 30 g protein"), but never a ceiling.
  if (meal && (known(facts, "protein_g", true) ?? 0) >= HIGH_PROTEIN_MIN_G) out.push("high-protein");
  if ((known(facts, "fiber_g", true) ?? 0) >= FIBER_RICH_MIN_G) out.push("fiber-rich");
  const calories = known(facts, "calories");
  if (meal && show_calories && calories !== null && calories < UNDER_CALORIES_MAX) out.push("under-500");
  if (meal && facts.veg_g !== null && facts.veg_g >= VEGGIE_PACKED_MIN_G) out.push("veggie-packed");
  if (!meal) {
    const sugar = known(facts, "sugar_g");
    if (sugar !== null && sugar <= LOW_SUGAR_DRINK_MAX_G) out.push("low-sugar");
    if (!facts.alcoholic) out.push("alcohol-free");
  }
  return out;
}

/** The badges for a card: the person's goals first, then list order, at most CARD_BADGE_LIMIT. */
export function card_badges(badges: readonly Badge[], goals: readonly HealthGoal[], limit = CARD_BADGE_LIMIT): Badge[] {
  const wanted = new Set(goals.flatMap((g) => GOAL_BADGES[g]));
  const first = badges.filter((b) => wanted.has(b));
  const rest = badges.filter((b) => !wanted.has(b));
  return [...first, ...rest].slice(0, limit);
}
