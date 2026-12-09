// The pantry (Premium): ingredients the person already has, with an optional amount and unit. Kept on the phone for
// each account. Adding something already there updates it instead of listing it twice.
import type { KeyValueStorage } from "../saved/savedRecipes";
import { ingredient_key } from "./ingredientNames";
import { one_at_a_time_for } from "../saved/keyQueue";

/**
 * `added_at`: when it came into the pantry (or was last marked fresh), for "Use soon" (health/produce.ts). Items kept
 * before this existed get the time the app first reads them, so nothing is called old on day one.
 */
export type PantryItem = { id: string; name: string; quantity: string; unit: string; updated_at: string; added_at: string };

const MAX_ITEMS = 300;

function parse_items(v: unknown): PantryItem[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): PantryItem[] => {
    if (!x || typeof x !== "object") return [];
    const i = x as Record<string, unknown>;
    if (typeof i.id !== "string" || typeof i.name !== "string" || !i.name.trim()) return [];
    const text = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : "");
    const added = text(i.added_at, 40);
    return [
      {
        id: i.id,
        name: i.name.slice(0, 80),
        quantity: text(i.quantity, 20),
        unit: text(i.unit, 20),
        updated_at: text(i.updated_at, 40),
        added_at: added && !Number.isNaN(Date.parse(added)) ? added : "",
      },
    ];
  });
}
const by_name = (a: PantryItem, b: PantryItem) => a.name.localeCompare(b.name);
const clean = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const pantry_storage_name = (uid: string) => `mealsandmixers.pantry.v1.${encodeURIComponent(uid)}`;

/** Each pantry item's comparable name, mapped to how the person wrote it (for "you have …"). */
export const pantry_keys = <T extends Pick<PantryItem, "name">>(items: readonly T[]): Map<string, string> =>
  new Map(items.map((i) => [ingredient_key(i.name), i.name] as const).filter(([k]) => k));

export type PantryChange = { items: PantryItem[]; duplicate?: PantryItem };

export function create_pantry(
  storage: KeyValueStorage,
  uid: string,
  { now = () => new Date(), new_id = random_id }: { now?: () => Date; new_id?: () => string } = {},
) {
  const name = pantry_storage_name(uid);
  // Shared with every other store object for this account's list (see keyQueue.ts).
  const one_at_a_time = one_at_a_time_for(storage, name);
  async function read(): Promise<PantryItem[]> {
    // A failed read is passed on, so a change stops instead of saving over the stored data; only data that can't be
    // parsed (damaged) is read as empty.
    const raw = await storage.getItem(name);
    let items: PantryItem[];
    try {
      items = parse_items(JSON.parse(raw ?? "[]")).sort(by_name);
    } catch {
      return [];
    }
    // The first run with "Use soon": items without a date count from now, and that is saved.
    if (items.some((i) => !i.added_at)) {
      const at = now().toISOString();
      items = items.map((i) => (i.added_at ? i : { ...i, added_at: at }));
      await storage.setItem(name, JSON.stringify(items));
    }
    return items;
  }
  const write = async (items: PantryItem[]) => {
    const sorted = [...items].sort(by_name);
    await storage.setItem(name, JSON.stringify(sorted));
    return sorted;
  };
  return {
    list: () => one_at_a_time(read),
    /**
     * Adds an ingredient, or updates the one already there with the same name (an amount given now replaces the old
     * one). `duplicate` is set when it was already in the pantry, so the screen can say so.
     */
    add(input: { name: string; quantity?: string; unit?: string }): Promise<PantryChange> {
      return one_at_a_time(async () => {
        const item_name = clean(input.name, 80);
        if (!item_name || !ingredient_key(item_name)) throw new Error("Type an ingredient.");
        const items = await read();
        const key = ingredient_key(item_name);
        const existing = items.find((i) => ingredient_key(i.name) === key);
        const at = now().toISOString();
        if (existing) {
          const quantity = clean(input.quantity, 20);
          // Added again: a fresh batch, so "Use soon" starts over.
          const updated = { ...existing, ...(quantity ? { quantity, unit: clean(input.unit, 20) } : {}), updated_at: at, added_at: at };
          return { items: await write(items.map((i) => (i.id === existing.id ? updated : i))), duplicate: updated };
        }
        if (items.length >= MAX_ITEMS) throw new Error(`The pantry can hold up to ${MAX_ITEMS} items.`);
        const item = {
          id: new_id(),
          name: item_name,
          quantity: clean(input.quantity, 20),
          unit: clean(input.unit, 20),
          updated_at: at,
          added_at: at,
        };
        return { items: await write([...items, item]) };
      });
    },
    /** Adds several ingredients at once (from a photo), skipping any already there. */
    add_many(names: string[]): Promise<{ items: PantryItem[]; added: number }> {
      return one_at_a_time(async () => {
        const items = await read();
        const keys = new Set(items.map((i) => ingredient_key(i.name)));
        const at = now().toISOString();
        let added = 0;
        for (const raw of names) {
          const n = clean(raw, 80);
          const key = ingredient_key(n);
          if (!n || !key || keys.has(key) || items.length >= MAX_ITEMS) continue;
          keys.add(key);
          items.push({ id: new_id(), name: n, quantity: "", unit: "", updated_at: at, added_at: at });
          added += 1;
        }
        return { items: await write(items), added };
      });
    },
    /** Changes an item's name, amount or unit. Renaming it to something already in the pantry is refused. */
    update(id: string, input: { name: string; quantity: string; unit: string }): Promise<PantryItem[]> {
      return one_at_a_time(async () => {
        const items = await read();
        const item_name = clean(input.name, 80);
        if (!item_name || !ingredient_key(item_name)) throw new Error("Type an ingredient.");
        const key = ingredient_key(item_name);
        if (items.some((i) => i.id !== id && ingredient_key(i.name) === key)) throw new Error(`${item_name} is already in your pantry.`);
        const at = now().toISOString();
        return write(
          items.map((i) =>
            i.id === id ? { ...i, name: item_name, quantity: clean(input.quantity, 20), unit: clean(input.unit, 20), updated_at: at } : i,
          ),
        );
      });
    },
    /** "Still fresh": the item's "Use soon" date starts again from now. */
    mark_fresh: (id: string) =>
      one_at_a_time(async () => {
        const at = now().toISOString();
        return write((await read()).map((i) => (i.id === id ? { ...i, added_at: at } : i)));
      }),
    restore(item: PantryItem) {
      return one_at_a_time(async () => {
        const items = await read();
        if (items.some((i) => i.id === item.id)) return items;
        if (items.some((i) => ingredient_key(i.name) === ingredient_key(item.name)))
          throw new Error(`${item.name} is already in your pantry.`);
        if (items.length >= MAX_ITEMS) throw new Error("Your pantry is full. Remove an ingredient first.");
        return write([...items, item]);
      });
    },
    remove: (id: string) => one_at_a_time(async () => write((await read()).filter((i) => i.id !== id))),
  };
}

export type Pantry = ReturnType<typeof create_pantry>;

function random_id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
