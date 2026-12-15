// The one-time Snap tip is stored on the device. Keep the storage key so users who saw it do not see it again.
import type { KeyValueStorage } from "../saved/savedRecipes";

export const TIPS = ["snap"] as const;
export type Tip = (typeof TIPS)[number];

const KEY = "recipeak.tips.v1";

/** Reads which tips were seen, keeping only known ones, so a damaged value never crashes or repeats every tip. */
export function parse_seen_tips(raw: string | null): Set<Tip> {
  if (!raw) return new Set();
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return new Set();
    return new Set(data.filter((v): v is Tip => (TIPS as readonly string[]).includes(v as string)));
  } catch {
    return new Set();
  }
}

export function create_tip_store(storage: KeyValueStorage) {
  return {
    async load(): Promise<Set<Tip>> {
      return parse_seen_tips(await storage.getItem(KEY));
    },
    async save(seen: Set<Tip>): Promise<void> {
      await storage.setItem(KEY, JSON.stringify([...seen]));
    },
    async reset(): Promise<void> {
      await storage.removeItem(KEY);
    },
  };
}

export function tip_is_due(tip: Tip, seen: Set<Tip>): boolean {
  return !seen.has(tip);
}
