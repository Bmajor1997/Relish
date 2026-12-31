// Saved recipes belong to the signed-in account: each account has its own list, so people who share a phone never
// see each other's recipes or share one free limit. The lists live on the phone for now (see docs/PROJECT-PLAN.md:
// account sync comes later). Each recipe can keep its own photo, stored privately on the phone (see photoStore.ts).
import { parse_recipe, parse_saved_list } from "../recipes/parse";
import { merge_saved, parse_removed, saved_key, type RemovedRecipe } from "./savedMerge";
import type { Kind, Recipe, SavedRecipe } from "../recipes/types";

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type PhotoStore = {
  keep_photo(sourceUri: string, id: string): Promise<string>;
  remove_photo(uri: string): void;
};

/** Before 2026-11-15 there was one list for the whole phone. The first account to open Saved after the update takes it over. */
const DEVICE_WIDE_NAME = "mealsandmixers.saved.v1";
export const saved_storage_name = (uid: string) => `mealsandmixers.saved.v2.${encodeURIComponent(uid)}`;
/** Recipes removed from Saved, with when, so a synced copy on another phone doesn't bring them back (Premium sync). */
export const removed_storage_name = (uid: string) => `mealsandmixers.saved.removed.v1.${encodeURIComponent(uid)}`;
const MAX_REMOVED = 1000;
const MAX_SAVED = 500;
// Account stores are recreated on sign-in. Pending writes must remain ordered across those instances.
const queues = new WeakMap<KeyValueStorage, Map<string, Promise<unknown>>>();

/** Thrown when a free account already has its free saved recipes and tries to save another. */
export class SavedLimitError extends Error {
  constructor(readonly limit: number) {
    super(`The free plan keeps up to ${limit} saved recipes.`);
  }
}
/** The free plan's own recipes are all used: Premium adds more. */
export class OwnRecipeLimitError extends Error {
  constructor(readonly limit: number) {
    super(`Free accounts can add ${limit} of their own recipes. Premium keeps all of them, backed up.`);
  }
}

/** Another saved recipe already has this name (names are how Saved tells recipes apart). */
export class OwnRecipeNameError extends Error {
  constructor(readonly title: string) {
    super(`You already have a recipe called "${title}" in Saved. Give this one a different name.`);
  }
}
const no_photos: PhotoStore = { keep_photo: async (uri) => uri, remove_photo: () => {} };

/** The saved recipes of one account (`uid`, the signed-in user's id). */
export function create_saved_recipes(
  storage: KeyValueStorage,
  uid: string,
  { now = () => new Date(), new_id = random_id, photos = no_photos }: { now?: () => Date; new_id?: () => string; photos?: PhotoStore } = {},
) {
  if (!uid) throw new Error("Saved recipes need a signed-in account.");
  const storage_name = saved_storage_name(uid);
  let moved_over: Promise<void> | null = null;

  /** Moves the old phone-wide list (if any) into this account, once, and removes it so no other account gets it. */
  function take_over_device_list(): Promise<void> {
    moved_over ??= (async () => {
      if ((await storage.getItem(storage_name)) !== null) return;
      const old = await storage.getItem(DEVICE_WIDE_NAME);
      if (old === null) return;
      await storage.setItem(storage_name, old);
      await storage.removeItem(DEVICE_WIDE_NAME);
    })().catch((error) => {
      moved_over = null;
      throw error;
    });
    return moved_over;
  }

  async function read(): Promise<SavedRecipe[]> {
    await take_over_device_list();
    const raw = await storage.getItem(storage_name);
    if (!raw) return [];
    try {
      return parse_saved_list(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  const write = (list: SavedRecipe[]) => storage.setItem(storage_name, JSON.stringify(list));
  const removed_name = removed_storage_name(uid);
  async function read_removed(): Promise<RemovedRecipe[]> {
    const raw = await storage.getItem(removed_name);
    try {
      return raw ? parse_removed(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  }
  const write_removed = (list: RemovedRecipe[]) => storage.setItem(removed_name, JSON.stringify(list.slice(-MAX_REMOVED)));
  // Every change reads the list and writes it back, so changes run one at a time: a cover found in the background
  // can't write back a list from before a removal (bringing the recipe back) or a save (dropping it).
  let account_queues = queues.get(storage);
  if (!account_queues) {
    account_queues = new Map();
    queues.set(storage, account_queues);
  }
  const pending = account_queues;
  const one_at_a_time = <T>(change: () => Promise<T>): Promise<T> => {
    const run = (pending.get(storage_name) ?? Promise.resolve()).then(change);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    pending.set(storage_name, settled);
    void settled.then(() => {
      if (pending.get(storage_name) === settled) pending.delete(storage_name);
    });
    return run;
  };
  // A photo file is deleted only once no saved recipe refers to it, and only after the list without it is written.
  const remove_unused = (uri: string, kept: SavedRecipe[]) => {
    if (!kept.some((s) => s.photo_uri === uri)) photos.remove_photo(uri);
  };

  return {
    list: () => one_at_a_time(read),
    /** `limit` is the free plan's cap (leave it out for subscribers). Re-saving a recipe already in Saved is always allowed. */
    save(
      kind: Kind,
      recipe: Recipe,
      photoUri?: string | null,
      {
        limit,
        ai,
        unchecked,
        bundled_id,
        image_url,
      }: { limit?: number; ai?: boolean; unchecked?: boolean; bundled_id?: string; image_url?: string | null } = {},
    ): Promise<SavedRecipe> {
      return one_at_a_time(async () => {
        const list = await read();
        // Saving the same recipe twice moves it to the top instead of making a copy.
        // Whatever its capitals: sync matches names in lower case, so two copies would count as one there, and removing
        // either would remove both.
        const key = recipe.title.trim().toLowerCase();
        const replaced = list.filter((s) => saved_key(s) === key);
        const others = list.filter((s) => saved_key(s) !== key);
        // Never replace the person's own recipe with one of the same name from Relish, whatever its capitals (sync
        // tells recipes apart by the name in lower case).
        if (replaced.some((s) => s.mine)) throw new OwnRecipeNameError(recipe.title);
        // The free limit counts recipes from Relish only; the person's own recipes are outside it.
        if (limit !== undefined && replaced.length === 0 && others.filter((s) => !s.mine).length >= limit) throw new SavedLimitError(limit);
        if (others.length >= MAX_SAVED) throw new Error(`You can save up to ${MAX_SAVED} recipes. Remove some to save more.`);
        const id = new_id();
        // A photo that isn't kept still lets the recipe save, just without its picture.
        // A bundled dish's photo ships with the app, so it's shown from there instead of a copy that could go missing.
        const fresh = photoUri && !bundled_id ? await photos.keep_photo(photoUri, id).catch(() => null) : null;
        // Saving again without a cover on screen keeps the cover it was saved with, rather than losing it.
        const photo_uri = fresh ?? (bundled_id ? null : (replaced.find((s) => s.photo_uri)?.photo_uri ?? null));
        image_url ??= replaced.find((s) => s.image_url)?.image_url ?? null;
        // Saving again keeps the folder it was in.
        const folder = replaced.find((s) => s.folder)?.folder;
        const at = now().toISOString();
        const entry: SavedRecipe = {
          id,
          saved_at: at,
          updated_at: at,
          kind,
          recipe,
          photo_uri,
          ...(ai ? { ai: true } : {}),
          ...(unchecked ? { unchecked: true } : {}),
          ...(bundled_id ? { bundled_id } : {}),
          ...(image_url ? { image_url } : {}),
          ...(folder ? { folder } : {}),
        };
        const next = [entry, ...others];
        await write(next);
        // Saved again after a removal: the removal no longer applies.
        const removed = await read_removed();
        if (removed.some((r) => r.key === saved_key(entry))) await write_removed(removed.filter((r) => r.key !== saved_key(entry)));
        for (const old of replaced) if (old.photo_uri) remove_unused(old.photo_uri, next);
        return entry;
      });
    },
    /**
     * Adds the person's own recipe, or changes one (`id`). Own recipes have their own free limit (`limit`, left out for
     * Premium), separate from the saved-recipe one, and it only stops adding a new one. `photo_uri`: a new photo to keep, null to take its photo away, or leave it out to keep the one it has.
     * Names are unique in Saved (synced copies are matched by name), so a name another saved recipe has is refused.
     */
    save_own(
      kind: Kind,
      recipe: Recipe,
      { id, photo_uri, limit }: { id?: string; photo_uri?: string | null; limit?: number } = {},
    ): Promise<SavedRecipe> {
      return one_at_a_time(async () => {
        const list = await read();
        const existing = id ? list.find((s) => s.id === id && s.mine) : undefined;
        if (id && !existing) throw new Error("That recipe is no longer in Saved.");
        const key = recipe.title.trim().toLowerCase();
        if (list.some((s) => s.id !== existing?.id && saved_key(s) === key)) throw new OwnRecipeNameError(recipe.title);
        // Kept only if it reads back the way every saved recipe is read (limits on lengths and counts).
        try {
          parse_recipe(recipe);
        } catch {
          throw new Error("That recipe is too long to save. Shorten some ingredients or steps.");
        }
        // The free plan's limit is on adding: own recipes already there can always be opened, changed and planned.
        if (!existing && limit !== undefined && list.filter((s) => s.mine).length >= limit) throw new OwnRecipeLimitError(limit);
        if (!existing && list.length >= MAX_SAVED) throw new Error(`You can save up to ${MAX_SAVED} recipes. Remove some to save more.`);
        const entry_id = existing?.id ?? new_id();
        let photo = existing?.photo_uri ?? null;
        if (photo_uri === null) photo = null;
        // A changed photo goes to a file of its own, so the old one is only removed once the new one is kept and saved.
        else if (photo_uri && photo_uri !== existing?.photo_uri)
          photo = await photos.keep_photo(photo_uri, existing ? `${entry_id}-${new_id()}` : entry_id).catch(() => photo);
        const at = now().toISOString();
        const entry: SavedRecipe = {
          id: entry_id,
          saved_at: existing?.saved_at ?? at,
          updated_at: at,
          kind,
          recipe,
          photo_uri: photo,
          mine: true,
          ...(existing?.folder ? { folder: existing.folder } : {}),
        };
        const next = existing ? list.map((s) => (s.id === existing.id ? entry : s)) : [entry, ...list];
        await write(next);
        const removed = await read_removed();
        // Renamed: the old name counts as removed, so a synced copy under it doesn't come back as a second recipe.
        const old_key = existing && saved_key(existing) !== key ? saved_key(existing) : null;
        const kept_removed = removed.filter((r) => r.key !== key);
        if (old_key) kept_removed.push({ key: old_key, at });
        if (old_key || kept_removed.length !== removed.length) await write_removed(kept_removed);
        if (existing?.photo_uri && existing.photo_uri !== photo) remove_unused(existing.photo_uri, next);
        return entry;
      });
    },
    remove(id: string): Promise<void> {
      return one_at_a_time(async () => {
        const list = await read();
        const next = list.filter((s) => s.id !== id);
        await write(next);
        const gone = list.filter((s) => s.id === id);
        if (gone.length) {
          const keys = new Set(gone.map(saved_key));
          const at = now().toISOString();
          await write_removed([...(await read_removed()).filter((r) => !keys.has(r.key)), ...[...keys].map((key) => ({ key, at }))]);
        }
        for (const old of gone) if (old.photo_uri) remove_unused(old.photo_uri, next);
      });
    },
    /** Moves a saved recipe into a folder, or out of any folder with null (Premium; the screen checks). */
    set_folder(id: string, folder: string | null): Promise<void> {
      const name = folder?.trim().slice(0, 40) || null;
      return one_at_a_time(async () => {
        const list = await read();
        if (!list.some((s) => s.id === id)) return;
        const at = now().toISOString();
        await write(
          list.map((s) => {
            if (s.id !== id) return s;
            const { folder: _old, ...rest } = s;
            return { ...rest, updated_at: at, ...(name ? { folder: name } : {}) };
          }),
        );
      });
    },
    /** The account's folder names, most used first. */
    async folders(): Promise<string[]> {
      const counts = new Map<string, number>();
      for (const s of await one_at_a_time(read)) if (s.folder) counts.set(s.folder, (counts.get(s.folder) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
    },
    /**
     * Merges the account's synced copy (Premium) into this phone's list, one change at a time like every other, and
     * returns what to send back. The newest change to each recipe wins; a removal wins over anything older.
     */
    apply_sync(remote: { items: SavedRecipe[]; removed: RemovedRecipe[] }): Promise<{ items: SavedRecipe[]; removed: RemovedRecipe[] }> {
      return one_at_a_time(async () => {
        const list = await read();
        const merged = merge_saved({
          local: list,
          remote: remote.items,
          local_removed: await read_removed(),
          remote_removed: remote.removed,
        });
        await write(merged.items);
        await write_removed(merged.removed);
        for (const old of list) if (old.photo_uri && !merged.items.some((s) => s.id === old.id)) remove_unused(old.photo_uri, merged.items);
        return merged;
      });
    },
    /**
     * Gives a saved recipe made with AI whose kept photo went missing its library photo's address, once the recipe
     * screen finds it on the server, so Saved shows it again. A recipe that has a photo is never changed.
     */
    restore_cover(id: string, image_url: string): Promise<boolean> {
      return one_at_a_time(async () => {
        const list = await read();
        const item = list.find((s) => s.id === id);
        if (!item || item.bundled_id || item.photo_uri || item.image_url || !image_url) return false;
        await write(list.map((s) => (s.id === id ? { ...s, image_url } : s)));
        return true;
      });
    },
    async find(id: string): Promise<SavedRecipe | undefined> {
      return (await one_at_a_time(read)).find((s) => s.id === id);
    },
  };
}

export type SavedRecipes = ReturnType<typeof create_saved_recipes>;

/** What Saved is while nobody is signed in: empty, and nothing can be saved. */
export const SIGNED_OUT_SAVED: SavedRecipes = {
  list: async () => [],
  save: async () => {
    throw new Error("Sign in to save recipes.");
  },
  save_own: async () => {
    throw new Error("Sign in to add your own recipes.");
  },
  remove: async () => {},
  set_folder: async () => {},
  folders: async () => [],
  apply_sync: async () => ({ items: [], removed: [] }),
  restore_cover: async () => false,
  find: async () => undefined,
};

function random_id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
