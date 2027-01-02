// The recipes someone has a cooking timer for, kept on this phone so that the timer's alert can open the right one, also
// after Relish was closed. Each account has its own list. A recipe leaves it when its last timer does.
import type { CurrentRecipe } from "../AppContext";
import { parse_recipe } from "../recipes/parse";
import type { KeyValueStorage } from "../saved/savedRecipes";
import type { CookSession, CookTimer } from "./cookSession";

export type ReadyRecipe = Extract<CurrentRecipe, { status: "ready" }>;
/** Whose recipe it is, the recipe as it was opened, and the servings it is being cooked for. */
export type CookPlace = { uid: string; current: ReadyRecipe; servings: number };
export type KeptPlace = { place: CookPlace; session: CookSession };
export type PlaceStorage = Pick<KeyValueStorage, "getItem" | "setItem" | "removeItem">;

export const cooking_storage_name = (uid: string) => `mealsandmixers.cooking.v1.${encodeURIComponent(uid)}`;

/** A short name for a recipe's session key, which holds the whole recipe and is too long for an alert. */
export function place_id(key: string): string {
  // Two 32-bit rolling hashes: enough to tell a handful of recipes apart, and the same after a restart.
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < key.length; i += 1) {
    a = Math.imul(a ^ key.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ key.charCodeAt(i), 0x5bd1e995);
    b ^= b >>> 15;
  }
  return [a, b].map((part) => (part >>> 0).toString(36)).join("-");
}

const is_number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function parse_timer(raw: unknown): CookTimer | null {
  const { id, minutes, name, ends } = (raw ?? {}) as Record<string, unknown>;
  return is_number(id) && is_number(minutes) && is_number(ends) && typeof name === "string" ? { id, minutes, name, ends } : null;
}

/** What was written, checked, or null when it can't be used. */
function parse_place(raw: unknown, uid: string): KeptPlace | null {
  try {
    const { place, session } = raw as KeptPlace;
    const stored = place.current;
    if (stored.status !== "ready" || (stored.kind !== "meal" && stored.kind !== "cocktail")) return null;
    const recipe = parse_recipe(stored.recipe);
    const timers = session.timers.flatMap((timer) => parse_timer(timer) ?? []);
    if (!timers.length || !is_number(session.screen) || !is_number(session.touched) || !is_number(place.servings)) return null;
    // The recipe page tells these two by being the very same recipe as the one on screen.
    const again = (kept: unknown) => (kept && same(kept, stored.recipe) ? recipe : undefined);
    const current: ReadyRecipe = {
      ...stored,
      recipe,
      loggedRecipe: again(stored.loggedRecipe),
      uncheckedRecipe: again(stored.uncheckedRecipe),
    };
    return {
      place: { uid, current, servings: place.servings },
      session: {
        screen: Math.min(Math.max(0, Math.trunc(session.screen)), 999),
        checked: session.checked.filter((index) => Number.isInteger(index) && index >= 0 && index < recipe.ingredients.length),
        timers,
        touched: session.touched,
      },
    };
  } catch {
    return null;
  }
}

/** What this account has kept. Words that can't be used are left out; a phone that can't be read is an error. */
export async function read_places(storage: PlaceStorage, uid: string): Promise<KeptPlace[]> {
  const stored = (await storage.getItem(cooking_storage_name(uid))) ?? "[]";
  try {
    const raw: unknown = JSON.parse(stored);
    return Array.isArray(raw) ? raw.flatMap((item) => parse_place(item, uid) ?? []) : [];
  } catch {
    return [];
  }
}

export async function write_places(storage: PlaceStorage, uid: string, kept: readonly KeptPlace[]): Promise<void> {
  const name = cooking_storage_name(uid);
  if (kept.length) await storage.setItem(name, JSON.stringify(kept));
  else await storage.removeItem(name);
}
