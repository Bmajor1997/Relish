// Finds a bundled dish by the id a saved recipe, meal plan, Recently viewed entry or open recipe kept. A dish that was
// consolidated into another (a duplicate hidden with "merged_into" in data/curated-photos/manifest.json) is followed to
// the dish that was kept, so its photo, Related row and versions still work. Use this, not COLLECTION.find, for ids.
import { COLLECTION, type CollectionDish, RETIRED_IDS } from "./collectionPhotos";

// Built when first needed, and again if the collection changes (tests add dishes).
let by_id = new Map<string, CollectionDish>();
let built_for = -1;
function index(): Map<string, CollectionDish> {
  if (built_for !== COLLECTION.length) {
    by_id = new Map(COLLECTION.map((dish) => [dish.id, dish]));
    built_for = COLLECTION.length;
  }
  return by_id;
}

/** The id a dish has now: the kept dish's id for a retired one, otherwise the id itself. */
export const current_dish_id = (id: string): string => RETIRED_IDS[id] ?? id;

/** The bundled dish for an id, following a retired id to the dish it became; null when there is none. */
export function dish_by_id(id: string | null | undefined): CollectionDish | null {
  return id ? (index().get(current_dish_id(id)) ?? null) : null;
}
