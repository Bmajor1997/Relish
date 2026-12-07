// Opening a Portion log entry's recipe: the copy that was logged, with its library photo when it has one.
import { router } from "expo-router";
import type { CurrentRecipe } from "../AppContext";
import { bundled_photo_uri } from "../recipes/bundled";
import { dish_by_id } from "../recipes/dishById";
import { NO_IMAGE } from "../recipes/types";
import type { PortionEntry } from "./portionLog";

/** The recipe page for a logged entry: the copy that was logged, never the recipe as it is now. */
export async function open_logged_recipe(entry: PortionEntry, set_current: (value: CurrentRecipe | null) => void) {
  const dish = entry.bundled_id ? dish_by_id(entry.bundled_id) : null;
  set_current({
    status: "ready",
    kind: entry.kind,
    recipe: entry.recipe,
    guesses: [{ name: entry.recipe.title, confidence: "high", image: NO_IMAGE }],
    selected: 0,
    image: NO_IMAGE,
    localPhoto: dish ? await bundled_photo_uri(dish) : null,
    savedId: null,
    picked: true,
    // The version it was logged as, so "Add to log" here records the same version again.
    loggedVersion: entry.version,
    loggedRecipe: entry.recipe,
    // Its photo, but opened as itself, so labels and options come from the logged copy.
    ...(dish ? { coverDishId: dish.id } : {}),
    // The person's own recipe opens as theirs (Edit, no AI versions or library photo); the page finds it in Saved.
    ...(entry.mine ? { mine: true, ownCoverId: entry.saved_id ?? entry.recipe.title } : {}),
  });
  router.push("/recipe");
}
