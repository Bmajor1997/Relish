// "Recently viewed" on Home: the last recipes this account opened, newest first. A bundled dish is kept by its id;
// a recipe made with AI is kept whole (with its library photo's path), so reopening it never asks the AI again.
import type { KeyValueStorage } from "../saved/savedRecipes";
import { current_dish_id } from "./dishById";
import { normalize_dish_name } from "./dishName";
import { LIBRARY_IMAGE, parse_recipe } from "./parse";
import type { Kind, Recipe } from "./types";

const MAX = 12;
const pending_writes = new WeakMap<KeyValueStorage, Map<string, Promise<void>>>();
/** Before 2026-11-23 the list held only bundled dish ids. It is read once and moved over. */
const old_storage_name = (uid: string) => `mealsandmixers.recent.v1.${encodeURIComponent(uid)}`;
export const recent_storage_name = (uid: string) => `mealsandmixers.recent.v2.${encodeURIComponent(uid)}`;
/** Every name this account's list has been kept under, for deleting an account. */
export const recent_storage_names = (uid: string) => [recent_storage_name(uid), old_storage_name(uid)];

export type RecentEntry =
  | { type: "bundled"; id: string }
  /** `unchecked`: its second check didn't finish, so it reopens with that warning. */
  | { type: "generated"; kind: Kind; name: string; recipe: Recipe; image_url: string | null; unchecked?: boolean };

// A bundled dish is keyed by its id now, so a duplicate consolidated into another dish (RETIRED_IDS) and the dish it
// became are one entry, never two.
const key_of = (entry: RecentEntry) =>
  entry.type === "bundled" ? `bundled|${current_dish_id(entry.id)}` : `generated|${entry.kind}|${normalize_dish_name(entry.name)}`;

function parse_entry(raw: unknown): RecentEntry | null {
  if (typeof raw === "string") return raw.length < 120 ? { type: "bundled", id: raw } : null;
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  if (v.type === "bundled") return typeof v.id === "string" && v.id.length < 120 ? { type: "bundled", id: v.id } : null;
  if (v.type !== "generated" || (v.kind !== "meal" && v.kind !== "cocktail")) return null;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 120) return null;
  try {
    const image_url = typeof v.image_url === "string" && LIBRARY_IMAGE.test(v.image_url) ? v.image_url : null;
    return {
      type: "generated",
      kind: v.kind,
      name: v.name,
      recipe: parse_recipe(v.recipe),
      image_url,
      ...(v.unchecked === true ? { unchecked: true } : {}),
    };
  } catch {
    return null;
  }
}

export function create_recently_viewed(storage: KeyValueStorage, uid: string) {
  const name = recent_storage_name(uid);
  const legacy_name = old_storage_name(uid);
  const writes = pending_writes.get(storage) ?? new Map<string, Promise<void>>();
  pending_writes.set(storage, writes);

  async function read_list(name: string): Promise<RecentEntry[] | null> {
    const stored = await storage.getItem(name);
    if (stored === null) return null;
    try {
      const raw = JSON.parse(stored) as unknown;
      return Array.isArray(raw) ? raw.flatMap((item) => parse_entry(item) ?? []) : [];
    } catch {
      return [];
    }
  }
  async function read(): Promise<RecentEntry[]> {
    const entries = (await read_list(name)) ?? (await read_list(legacy_name)) ?? [];
    const seen = new Set<string>();
    return entries
      .filter((e) => !seen.has(key_of(e)) && seen.add(key_of(e)))
      .map((e): RecentEntry => (e.type === "bundled" ? { type: "bundled", id: current_dish_id(e.id) } : e))
      .slice(0, MAX);
  }
  async function list(): Promise<RecentEntry[]> {
    await writes.get(name);
    return read().catch(() => []);
  }
  function add(added: RecentEntry): Promise<void> {
    const write = (writes.get(name) ?? Promise.resolve()).then(async () => {
      const entry: RecentEntry = added.type === "bundled" ? { type: "bundled", id: current_dish_id(added.id) } : added;
      const key = key_of(entry);
      const next = [entry, ...(await read()).filter((e) => key_of(e) !== key)].slice(0, MAX);
      await storage.setItem(name, JSON.stringify(next));
      await storage.removeItem(legacy_name);
    });
    const settled = write.catch(() => {});
    writes.set(name, settled);
    void settled.then(() => {
      if (writes.get(name) === settled) writes.delete(name);
    });
    return write;
  }
  return { list, add };
}

export type RecentlyViewed = ReturnType<typeof create_recently_viewed>;
