// Merging this phone's Saved list with the account's synced copy (Premium). Each recipe is matched by its title, as
// saving does (saving the same recipe twice replaces it), since its id differs on each phone.
import type { SavedRecipe } from "../recipes/types";

/** A recipe removed from Saved, and when, so a copy elsewhere that is older doesn't bring it back. */
export type RemovedRecipe = { key: string; at: string };

/** How many recipes the account copy holds (the server refuses more). A merge never drops any to fit. */
export const MAX_SYNCED = 500;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export const saved_key = (item: SavedRecipe): string => item.recipe.title.trim().toLowerCase();
const changed_at = (item: SavedRecipe): string => item.updated_at ?? item.saved_at;

export function parse_removed(v: unknown): RemovedRecipe[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((r): RemovedRecipe[] => {
    if (!r || typeof r !== "object") return [];
    const { key, at } = r as Record<string, unknown>;
    return typeof key === "string" && key && key.length <= 200 && typeof at === "string" && ISO_TIME.test(at) ? [{ key, at }] : [];
  });
}

/**
 * The newest change to each recipe wins (saving again, or moving it to a folder); a removal wins over any change
 * made before it, and a recipe saved again after its removal comes back. A photo kept on this phone stays with its
 * recipe, since the synced copy has none.
 */
export function merge_saved({
  local,
  remote,
  local_removed,
  remote_removed,
}: {
  local: SavedRecipe[];
  remote: SavedRecipe[];
  local_removed: RemovedRecipe[];
  remote_removed: RemovedRecipe[];
}): { items: SavedRecipe[]; removed: RemovedRecipe[] } {
  const removed = new Map<string, string>();
  for (const r of [...local_removed, ...remote_removed]) if ((removed.get(r.key) ?? "") < r.at) removed.set(r.key, r.at);
  const mine = new Map(local.map((item) => [saved_key(item), item]));
  const chosen = new Map<string, SavedRecipe>();
  for (const item of [...local, ...remote]) {
    const key = saved_key(item);
    const other = chosen.get(key);
    // Ties go to this phone's copy, which comes first.
    if (!other || changed_at(item) > changed_at(other)) chosen.set(key, item);
  }
  const items: SavedRecipe[] = [];
  for (const [key, item] of chosen) {
    const gone = removed.get(key);
    if (gone && gone >= changed_at(item)) continue;
    // Brought back after its removal: the removal no longer applies.
    if (gone) removed.delete(key);
    const here = mine.get(key);
    // A newer copy from another phone keeps this phone's id (an open recipe still knows it is saved) and photo.
    items.push(here && here !== item ? { ...item, id: here.id, photo_uri: item.photo_uri ?? here.photo_uri } : item);
  }
  items.sort((a, b) => (a.saved_at < b.saved_at ? 1 : a.saved_at > b.saved_at ? -1 : 0));
  return {
    // Every recipe is kept, however many there are: going over MAX_SYNCED stops the upload (savedSync.ts), never a recipe.
    items,
    removed: [...removed].map(([key, at]) => ({ key, at })).sort((a, b) => (a.at < b.at ? -1 : 1)),
  };
}
