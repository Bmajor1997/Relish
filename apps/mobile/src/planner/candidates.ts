// The recipes the planner, pantry matches and picker choose from: the account's Saved recipes and Relish's library.
import { curated_version } from "../recipes/curatedVersions";
import { router } from "expo-router";
import type { CurrentRecipe } from "../AppContext";
import { bundled_photo_uri, bundled_recipe, current_bundled_copy } from "../recipes/bundled";
import { COLLECTION } from "../recipes/collectionPhotos";
import { NO_IMAGE, type SavedRecipe } from "../recipes/types";
import { saved_as_current, saved_bundled_dish } from "../saved/savedCover";
import type { Candidate } from "./pantryMatch";
import { dish_by_id } from "../recipes/dishById";

let library: Candidate[] | null = null;
/** Every library recipe (read once, then kept). */
export function library_candidates(): Candidate[] {
  library ??= COLLECTION.flatMap((dish) => {
    const recipe = bundled_recipe(dish);
    return recipe ? [{ kind: dish.kind, recipe, bundled_id: dish.id }] : [];
  });
  return library;
}

export const saved_candidates = (items: SavedRecipe[]): Candidate[] =>
  items.map((s) => ({
    kind: s.kind,
    recipe: s.recipe,
    saved_id: s.id,
    bundled_id: saved_bundled_dish(s)?.id,
    ...(s.ai ? { ai: true } : {}),
    ...(s.unchecked ? { unchecked: true } : {}),
    ...(s.mine ? { mine: true } : {}),
  }));

/** Saved recipes first (so a recipe in both opens as saved), then the library. */
export const all_candidates = (items: SavedRecipe[]): Candidate[] => [...saved_candidates(items), ...library_candidates()];

/**
 * Opens a planned, matched or picked recipe on the recipe screen: from Saved when it is still there (with its kept
 * photo), from the library with its photo, or as the copy kept with it.
 */
export async function open_candidate(
  candidate: Candidate,
  saved: SavedRecipe[],
  set_current: (value: CurrentRecipe | null) => void,
  destination: "/recipe" | "/cook" = "/recipe",
  is_current: () => boolean = () => true,
): Promise<void> {
  const kept = candidate.saved_id ? saved.find((s) => s.id === candidate.saved_id) : undefined;
  // A planned recipe opens at the servings it was planned for (the planner says "For 6" and shops for 6).
  const planned = candidate.servings ? { servings: candidate.servings } : {};
  let next_current: CurrentRecipe;
  if (kept) {
    next_current = { ...(await saved_as_current(kept)), ...planned };
  } else {
    // Someone's own recipe never borrows a library dish, even one with the same name.
    const dish = candidate.mine ? undefined : (dish_by_id(candidate.bundled_id) ?? undefined);
    // Linked to its library dish only when it is that dish's recipe, as Saved does (savedCover.ts): a diet version or
    // one with meat or dairy added opens as itself, so its labels and options come from its own ingredients, never
    // the original's ("Already vegan" on a version with chicken). It still shows the dish's photo.
    const library = dish ? bundled_recipe(dish) : null;
    const standard = dish && library && library.title === candidate.recipe.title ? dish : null;
    // A drink's written alcohol-free version (Tonight's alcohol-free suggestion) opens as that version of the library
    // drink, so the page says "Alcohol-free version" and the regular recipe is one tap away.
    const alcohol_free =
      !standard && dish?.kind === "cocktail" && library && curated_version(library, "non-alcoholic")?.title === candidate.recipe.title;
    const authored = dish && library && (!candidate.ai || standard) ? current_bundled_copy(dish, library, candidate.recipe.title) : null;
    const guesses = [{ name: standard?.name ?? candidate.recipe.title, confidence: "high" as const, image: NO_IMAGE }];
    next_current = {
      status: "ready",
      kind: candidate.kind,
      // The library's recipe as it is now, so a later correction (wording, an allergen) reaches a planned copy too.
      recipe: authored ?? candidate.recipe,
      guesses,
      selected: 0,
      image: NO_IMAGE,
      localPhoto: dish ? await bundled_photo_uri(dish) : null,
      savedId: null,
      picked: true,
      ...(dish ? (standard || alcohol_free ? { bundledId: dish.id } : { coverDishId: dish.id }) : {}),
      ...(alcohol_free ? { diet: "non-alcoholic" as const } : {}),
      // A copy of a recipe made with AI keeps its reminder to check ingredients and allergens, and Report.
      ...(candidate.ai ? { ai: true } : {}),
      ...(candidate.unchecked && !authored ? { uncheckedRecipe: candidate.recipe } : {}),
      // Someone's own recipe that has left Saved still opens as theirs.
      ...(candidate.mine ? { mine: true, ownCoverId: candidate.saved_id ?? candidate.recipe.title } : {}),
      ...planned,
    };
  }
  if (!is_current()) return;
  set_current(next_current);
  router.push(destination);
}
