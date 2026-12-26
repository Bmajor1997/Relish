// Where a saved recipe's cover photo comes from. A bundled dish always uses the photo that ships with the app (also
// for recipes saved before the dish id was kept, matched by name). A recipe made with AI uses its copy on this phone,
// then the shared library photo on the server if that copy is missing. The app's art shows only when neither exists.
import type { CurrentRecipe } from "../AppContext";
import { bundled_photo_uri, bundled_recipe, current_bundled_copy, find_bundled_dish } from "../recipes/bundled";
import type { CollectionDish } from "../recipes/collectionPhotos";
import { dish_by_id } from "../recipes/dishById";
import { with_ingredient_allergens } from "../recipes/allergenRisk";
import { NO_IMAGE, type SavedRecipe } from "../recipes/types";

/** The bundled dish a saved recipe came from, or null for one made with AI or the person's own. */
export function saved_bundled_dish(item: Pick<SavedRecipe, "mine" | "ai" | "bundled_id" | "kind" | "recipe">): CollectionDish | null {
  if (item.mine) return null;
  if (item.bundled_id) return dish_by_id(item.bundled_id);
  // Saved before the dish id was kept: recipes made with AI never take a bundled dish's photo.
  return item.ai ? null : find_bundled_dish(item.kind, item.recipe.title);
}

export type SavedCover = { source: number | null; uri: string | null; fallback_uri: string | null };

/** The cover to show for a saved recipe. `image_uri` turns a library path into a full address (api.image_uri). */
export function saved_cover(item: SavedRecipe, image_uri: (path: string | null) => string | null): SavedCover {
  const dish = saved_bundled_dish(item);
  if (dish) return { source: dish.source, uri: null, fallback_uri: null };
  const library = image_uri(item.image_url ?? null);
  return { source: null, uri: item.photo_uri ?? library, fallback_uri: item.photo_uri ? library : null };
}

/** The recipe screen's state for reopening a saved recipe, with its own cover and (for a bundled dish) its versions. */
export async function saved_as_current(item: SavedRecipe): Promise<Extract<CurrentRecipe, { status: "ready" }>> {
  const dish = saved_bundled_dish(item);
  // Diet versions are worked out from the bundled recipe only when the saved one is that recipe, not a version of it.
  const library = dish ? bundled_recipe(dish) : null;
  const standard = library != null && library.title === item.recipe.title;
  const authored = dish && library && (!item.ai || standard) ? current_bundled_copy(dish, library, item.recipe.title) : null;
  // A saved bundled dish opens as the library has it now, so a later correction (wording, an allergen) reaches it.
  // A saved AI recipe also gets the allergens its ingredients name, in case it was saved before that check existed.
  const recipe = authored ?? (item.ai ? with_ingredient_allergens(item.recipe) : item.recipe);
  return {
    status: "ready",
    kind: item.kind,
    recipe,
    guesses: [],
    selected: 0,
    image: item.image_url ? { status: "ready", url: item.image_url } : NO_IMAGE,
    localPhoto: dish ? await bundled_photo_uri(dish) : item.photo_uri,
    savedId: item.id,
    ai: item.ai,
    ...(item.unchecked ? { uncheckedRecipe: recipe } : {}),
    ...(item.mine ? { mine: true, ownCoverId: item.id } : {}),
    ...(dish ? (standard ? { bundledId: dish.id } : { coverDishId: dish.id }) : {}),
  };
}
