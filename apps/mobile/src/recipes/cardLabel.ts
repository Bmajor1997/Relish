// What a recipe card in Home and Explore stands for: the recipe it will actually open, and that recipe's badges. A
// Premium member who eats vegetarian or vegan opens that version of a bundled dish, and a drink in an alcohol-free row
// opens its written alcohol-free version (see useOpenWallDish), so a card is labelled from that recipe, never from
// the regular one. Badges are health/badges.ts: "Healthy choice" or "Alcohol-free" first, then the person's goals.
import { card_badges, recipe_badges, type Badge } from "../health/badges";
import { health_facts } from "../health/facts";
import { recipe_calories } from "../health/cardCalories";
import type { HealthGoal } from "../health/goals";
import { is_healthy_choice } from "../health/healthyChoice";
import { bundled_recipe, bundled_version } from "./bundled";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { curated_version } from "./curatedVersions";
import { BADGE_SHELVES, SHELVES, type ShelfId } from "./shelves";
import type { Diet, Kind, Recipe } from "./types";

/**
 * The recipe a bundled dish opens in: its vegetarian or vegan version when `diet` asks for one and the dish has its
 * own, otherwise the regular recipe (also when the regular one already fits the diet). For a drink with `alcohol_free`,
 * its written alcohol-free version when it has one (diet "non-alcoholic"). Null if it can't be read.
 */
export function opening_recipe(
  dish: CollectionDish,
  diet: Diet | null,
  alcohol_free = false,
): { recipe: Recipe; diet: Diet | null } | null {
  const regular = bundled_recipe(dish);
  if (!regular) return null;
  if (alcohol_free && dish.kind === "cocktail" && regular.cocktail?.alcoholic !== false) {
    const written = curated_version(regular, "non-alcoholic");
    if (written) return { recipe: written, diet: "non-alcoholic" };
  }
  const version = diet ? bundled_version(dish.id, diet) : null;
  return version && !version.already ? { recipe: version.recipe, diet } : { recipe: regular, diet: null };
}

/**
 * The entry a card in an alcohol-free row stands for: its written alcohol-free version, so Save and the saved mark
 * match the recipe the card shows and opens. The entry itself when the drink has no such version.
 */
export function alcohol_free_entry<T extends { dish: CollectionDish; recipe: Recipe; version: Diet | null }>(entry: T): T {
  const free = entry.dish.kind === "cocktail" ? opening_recipe(entry.dish, null, true) : null;
  return free && free.diet === "non-alcoholic" ? { ...entry, recipe: free.recipe, version: free.diet } : entry;
}

// Parsing a recipe for every card is wasteful, and the answer never changes while the app runs.
const opened = new Map<string, Recipe | null>();
function opened_recipe(dish: CollectionDish, diet: Diet | null, alcohol_free: boolean): Recipe | null {
  const key = `${dish.id}|${diet ?? ""}|${alcohol_free ? "af" : ""}`;
  if (!opened.has(key)) opened.set(key, opening_recipe(dish, diet, alcohol_free)?.recipe ?? null);
  return opened.get(key) ?? null;
}

/** The title a card shows: the alcohol-free version's own name when the card opens it. */
export function card_title(dish: CollectionDish, alcohol_free = false): string {
  return (alcohol_free && opened_recipe(dish, null, true)?.title) || dish.name;
}

/** Every badge of the recipe a card opens. */
export function dish_badges(dish: CollectionDish, diet: Diet | null, alcohol_free = false, show_calories = true): Badge[] {
  const recipe = opened_recipe(dish, diet, alcohol_free);
  return recipe ? recipe_badges(health_facts(recipe, dish.kind), show_calories) : [];
}

/** A card's badges: one in a row, two in a grid (health/rules.ts), for the recipe it opens. */
export function dish_card_badges(
  dish: CollectionDish,
  diet: Diet | null,
  goals: readonly HealthGoal[],
  limit: number,
  { alcohol_free = false, show_calories = true }: { alcohol_free?: boolean; show_calories?: boolean } = {},
): Badge[] {
  return card_badges(dish_badges(dish, diet, alcohol_free, show_calories), goals, limit);
}

const healthy = new Map<string, CollectionDish[]>();

/** Every meal that is a Healthy choice in the version this person opens: the "Healthy choices" row and its "See all". */
export function healthy_choice_dishes(diet: Diet | null): CollectionDish[] {
  const key = diet ?? "";
  let list = healthy.get(key);
  if (!list) {
    list = COLLECTION.filter((d) => {
      const recipe = d.kind === "meal" ? opened_recipe(d, diet, false) : null;
      return !!recipe && is_healthy_choice(health_facts(recipe, "meal"));
    });
    healthy.set(key, list);
  }
  return list;
}

const rows = new Map<string, CollectionDish[]>();

/**
 * A row's dishes for this person, checked against the version each card opens (`diet_of` a kind: a Premium vegetarian
 * or vegan opens that version), the same way Explore checks its rows: Healthy choices, the badge rows (High-protein,
 * Under 500 calories, Fiber-rich, Low-sugar drinks) and Dry January's meals under 500 calories. Other rows as they are.
 */
export function row_dishes(id: ShelfId, diet_of: (kind: Kind) => Diet | null): CollectionDish[] {
  const meal = diet_of("meal");
  const drink = diet_of("cocktail");
  if (id === "healthy-choices") return healthy_choice_dishes(meal);
  const badge_row = BADGE_SHELVES[id] ?? (id === "dry-january" ? BADGE_SHELVES["under-500"] : undefined);
  if (!badge_row) return SHELVES[id].dishes;
  const key = `${id}|${meal ?? ""}|${drink ?? ""}`;
  let list = rows.get(key);
  if (!list) {
    const earns = (d: CollectionDish) => {
      const recipe = d.kind === badge_row.kind ? opened_recipe(d, d.kind === "meal" ? meal : drink, false) : null;
      return !!recipe && recipe_badges(health_facts(recipe, d.kind)).includes(badge_row.badge);
    };
    list = id === "dry-january" ? [...SHELVES["alcohol-free"].dishes, ...COLLECTION.filter(earns)] : COLLECTION.filter(earns);
    rows.set(key, list);
  }
  return list;
}

/** A card's calories for its detail line ("294 cal"), from the recipe it opens; nothing with Show calories off. */
export function dish_card_calories(dish: CollectionDish, diet: Diet | null, alcohol_free = false, show_calories = true): string[] {
  if (!show_calories) return [];
  const recipe = opened_recipe(dish, diet, alcohol_free);
  return recipe ? recipe_calories(recipe, dish.kind) : [];
}
