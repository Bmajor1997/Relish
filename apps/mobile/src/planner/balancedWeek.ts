// "Plan a balanced week" and "Add a side salad?": the planner's glue between its recipes (Saved and Relish's library)
// and the pure rules in health/week.ts. Diet settings are applied here, before the picker sees anything.
import { BUNDLED_DIETS, bundled_version } from "../recipes/bundled";
import { bundled_diet_profile } from "../recipes/dietProfile";
import { diet_profile } from "../recipes/diets";
import { SHELVES } from "../recipes/shelves";
import type { Diet } from "../recipes/types";
import { health_facts } from "../health/facts";
import { goal_score, type HealthGoal } from "../health/goals";
import { is_veggie_forward, main_protein, type WeekCandidate, type WeekSoFar } from "../health/week";
import { saved_bundled_dish } from "../saved/savedCover";
import { library_candidates } from "./candidates";
import type { PlannedRecipe } from "./mealPlan";
import type { Candidate } from "./pantryMatch";

const BRUNCH = new Set(SHELVES.brunch.dishes.map((d) => d.id));
// Reviewed catalog roles stay stable even when a saved copy's title changes. These are standalone sides,
// dips and desserts, not full dinner dishes such as fish and chips or bangers and mash.
const NON_DINNER_IDS = new Set([
  "carrot-cake",
  "chocolate-cake",
  "chocolate-chip-cookies",
  "mashed-potatoes",
  "french-fries",
  "macaroni-salad",
  "potato-salad",
  "coleslaw",
  "guacamole",
  "hummus",
  "apple-pie",
  "churros",
  "tiramisu",
  "crepes",
  "brownies",
  "baklava",
  "creme-brulee",
  "flan",
  "cheesecake",
  "elote",
]);
const STANDALONE_SIDE =
  /^(?:(?:classic|creamy|buttery|garlic|crispy|golden|homemade)\s+)*(?:mashed potatoes|french fries|coleslaw|macaroni salad|potato salad|elote)(?:\s*\([^)]*\))?$/i;
// Personal recipes have no catalog role. Recognise dessert names, not words such as pie, bread, sauce or salsa
// anywhere in a title: those also occur in full savory dinners.
const DESSERT_OR_BREAKFAST =
  /\b(?:cake|cookies?|pudding|brownies?|ice cream|sorbet|pancakes?|waffles?|muffins?|smoothie|french toast|oatmeal|porridge|granola|scones?|cupcakes?|cheesecake|tiramisu|baklava|creme brulee|flan|custard|mousse|crumble|cobbler|donuts?|doughnuts?|churros|fudge|truffles?|macarons?|crepes?)\b(?:\s+with\s+.*|\s*\([^)]*\))?$/i;
const SWEET_PIE_OR_BREAD =
  /\b(?:(?:apple|pumpkin|pecan|cherry|peach|berry|blueberry|strawberry|raspberry|key lime|lemon meringue|chocolate|banoffee) (?:pie|tart)|(?:banana|pumpkin|zucchini) bread)\b/i;
const STANDALONE_EXTRA =
  /^(?:(?:classic|creamy|homemade|fresh|plain|garlic|tomato|red|green|herb|buttermilk)\s+)*(?:dip|salsa|guacamole|hummus|dressing|sauce|bread|biscuits?|lemonade|tea|coffee)(?:\s*\([^)]*\))?$/i;

/** What the planner calls the same recipe, so a week never repeats one. */
export const recipe_key = (c: Pick<Candidate, "bundled_id" | "saved_id" | "recipe" | "kind" | "mine" | "ai">): string =>
  saved_bundled_dish(c)?.id ?? c.saved_id ?? c.recipe.title.toLowerCase();

/** The candidate as the person would cook it: a library dish in their vegetarian or vegan version when it has one. */
function in_their_version(c: Candidate, diets: readonly Diet[]): Candidate {
  const diet = diets.includes("vegan") ? "vegan" : diets.includes("vegetarian") ? "vegetarian" : null;
  if (!diet || !c.bundled_id || !(BUNDLED_DIETS as readonly string[]).includes(diet)) return c;
  const version = bundled_version(c.bundled_id, diet);
  if (!version || version.already) return c;
  // The diet version is a library recipe, not the saved copy: without the saved reference, opening the planned dinner
  // shows this version, never the saved regular one (2026-12-09 review).
  const { saved_id: _saved, ...library } = c;
  return { ...library, recipe: version.recipe };
}

/** Whether a candidate meets every diet chosen in Settings (as its own version, when it has one). */
export function fits_diets(c: Candidate, diets: readonly Diet[]): boolean {
  const wanted = diets.filter((d) => d !== "non-alcoholic");
  if (!wanted.length) return true;
  const own = in_their_version(c, wanted);
  const profile =
    own === c && c.bundled_id && !c.saved_id ? bundled_diet_profile(c.bundled_id, c.recipe, "meal") : diet_profile(own.recipe, "meal");
  return wanted.every((d) => profile.fits.includes(d));
}

/** Dinners the balanced week may choose from: meals that suit dinner and the person's diets, in their own version. */
export function dinner_candidates(candidates: readonly Candidate[], diets: readonly Diet[]): Candidate[] {
  const seen = new Set<string>();
  return candidates.flatMap((c) => {
    if (c.kind !== "meal") return [];
    if (c.bundled_id) {
      if (BRUNCH.has(c.bundled_id) || NON_DINNER_IDS.has(c.bundled_id)) return [];
    } else {
      const title = c.recipe.title.normalize("NFD").replace(/\p{Diacritic}/gu, "");
      if (DESSERT_OR_BREAKFAST.test(title) || SWEET_PIE_OR_BREAD.test(title) || STANDALONE_SIDE.test(title) || STANDALONE_EXTRA.test(title))
        return [];
    }
    const key = recipe_key(c);
    if (seen.has(key) || !fits_diets(c, diets)) return [];
    seen.add(key);
    return [in_their_version(c, diets)];
  });
}

export const week_candidate = (c: Candidate, goals: readonly HealthGoal[]): WeekCandidate<Candidate> => {
  const facts = health_facts(c.recipe, "meal");
  return {
    item: c,
    key: recipe_key(c),
    protein: main_protein(c.recipe),
    veggie_forward: is_veggie_forward(facts),
    score: goal_score(facts, goals),
  };
};

/** The dinners already planned in the days shown. */
export function week_so_far(dinners: readonly PlannedRecipe[]): WeekSoFar {
  return {
    keys: dinners.map(recipe_key),
    proteins: dinners.map((d) => main_protein(d.recipe)),
    veggie_forward: dinners.filter((d) => is_veggie_forward(health_facts(d.recipe, "meal"))).length,
  };
}

let sides: Candidate[] | null = null;
/** Side salads from the library: salads and slaws with plenty of vegetables and no meat or fish of their own. */
export function salad_sides(): Candidate[] {
  sides ??= library_candidates().filter((c) => {
    if (c.kind !== "meal" || !/\b(?:salad|slaw)\b/i.test(c.recipe.title)) return false;
    const facts = health_facts(c.recipe, "meal");
    const protein = main_protein(c.recipe);
    return (facts.veg_g ?? 0) >= 100 && (protein === null || protein === "beans" || protein === "eggs" || protein === "tofu");
  });
  return sides;
}
