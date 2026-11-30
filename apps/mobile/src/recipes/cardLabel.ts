// The label on a recipe card in Home and Explore, so a person can spot a vegetable-forward meal before opening it.
// It is worked out from the recipe the card will actually open: a Premium member who eats vegetarian or vegan opens
// that version of a bundled dish (see useOpenWallDish), so the card is labelled from that version, not the regular
// recipe. The rule itself is vegetableForward.ts; drinks never get a label, and a recipe the rule can't check gets
// none. "Healthy choice" isn't used: the bundled recipes have no verified nutrition (see
// docs/VEGETABLE-FORWARD-LABEL.md).
import { bundled_recipe, bundled_version } from "./bundled";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import type { Diet, Recipe } from "./types";
import { is_vegetable_forward, VEGETABLE_FORWARD } from "./vegetableForward";

/**
 * The recipe a bundled dish opens in: its vegetarian or vegan version when `diet` asks for one and the dish has its
 * own, otherwise the regular recipe (also when the regular one already fits the diet). Null if it can't be read.
 */
export function opening_recipe(dish: CollectionDish, diet: Diet | null): { recipe: Recipe; diet: Diet | null } | null {
  const regular = bundled_recipe(dish);
  if (!regular) return null;
  const version = diet ? bundled_version(dish.id, diet) : null;
  return version && !version.already ? { recipe: version.recipe, diet } : { recipe: regular, diet: null };
}

// Parsing a recipe and running the rule for every card is wasteful, and the answer never changes while the app runs.
const answers = new Map<string, boolean>();

/** The card's label ("Vegetable-forward"), or null for a drink, a meal that doesn't qualify, or one that can't be read. */
export function card_label(dish: CollectionDish, diet: Diet | null): string | null {
  if (dish.kind !== "meal") return null;
  const key = `${dish.id}|${diet ?? ""}`;
  let ok = answers.get(key);
  if (ok === undefined) {
    const opened = opening_recipe(dish, diet);
    ok = !!opened && is_vegetable_forward(opened.recipe, "meal");
    answers.set(key, ok);
  }
  return ok ? VEGETABLE_FORWARD : null;
}

const shelves = new Map<string, CollectionDish[]>();

/** Every meal whose card shows the label for this diet: the "Vegetable-forward meals" row and its "See all". */
export function vegetable_forward_dishes(diet: Diet | null): CollectionDish[] {
  const key = diet ?? "";
  let list = shelves.get(key);
  if (!list) {
    list = COLLECTION.filter((d) => card_label(d, diet) !== null);
    shelves.set(key, list);
  }
  return list;
}
