// The shopping list (Premium): ingredients from saved or planned recipes, with the same ingredient in the same unit
// added together ("1 cup rice" and "1/2 cup rice" make "1 1/2 cups rice"). Kept on the phone for each account.
import type { KeyValueStorage } from "../saved/savedRecipes";
import { format_quantity, parse_quantity, scale_amount } from "../recipes/scale";
import type { Ingredient, Recipe } from "../recipes/types";
import { always_on_hand, ingredient_names } from "./ingredientNames";

export type ShoppingItem = {
  id: string;
  /** The ingredient, without how it is prepared ("onion", from "onion, finely diced"), in lowercase for matching. */
  name: string;
  /** How a recipe wrote the name, keeping its capitals ("Roma tomato"); shown instead of `name` when present. */
  label?: string;
  unit: string;
  /** The total when every amount is a number; null when some aren't ("a pinch"). For a range, its low end. */
  quantity: number | null;
  /** The high end when the total is a range ("2-4"): ranges are added end to end, so none is understated. */
  high?: number;
  /** Amounts that aren't numbers, as written. */
  extra: string[];
  checked: boolean;
  /** The recipes it is for. */
  from: string[];
  /**
   * Recipes whose screen added it ("Choose ingredients"), not yet matched to a planned meal. The meal plan's list
   * leaves these alone the first time it adds that recipe, so the two never double up.
   */
  picked?: string[];
};

export const MAX_ITEMS = 300;

/** A change would take the list past MAX_ITEMS (ticked items count too). Nothing is added, so nothing is half-added. */
export class ShoppingListFullError extends Error {
  constructor() {
    super(`Your shopping list is full (${MAX_ITEMS} items, counting ticked ones). Clear ticked items to make room.`);
  }
}
const UNITS: Record<string, string> = {
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tbsp: "tbsp",
  tbs: "tbsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tsp: "tsp",
  cup: "cup",
  cups: "cup",
  ounce: "oz",
  ounces: "oz",
  oz: "oz",
  pound: "lb",
  pounds: "lb",
  lb: "lb",
  lbs: "lb",
  clove: "clove",
  cloves: "clove",
  can: "can",
  cans: "can",
  bunch: "bunch",
  bunches: "bunch",
  head: "head",
  heads: "head",
  sprig: "sprig",
  sprigs: "sprig",
  stalk: "stalk",
  stalks: "stalk",
  ear: "ear",
  ears: "ear",
  slice: "slice",
  slices: "slice",
  jar: "jar",
  jars: "jar",
  bottle: "bottle",
  bottles: "bottle",
  package: "package",
  packages: "package",
  bag: "bag",
  bags: "bag",
  piece: "piece",
  pieces: "piece",
};
// Units counted one by one, so more than one is plural ("2 cans", "2 bunches"). The first word decides, so a size
// written with it ("can (28 oz)", "small bunch") is kept.
const PLURAL = new Set([
  "cup",
  "clove",
  "can",
  "bunch",
  "head",
  "sprig",
  "stalk",
  "ear",
  "slice",
  "jar",
  "bottle",
  "package",
  "bag",
  "piece",
]);

export const shopping_unit = (unit: string): string => {
  const u = unit.trim().toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ");
  if (UNITS[u]) return UNITS[u];
  // "cans (28 oz)", "small bunches": the counted word is made singular, the size stays as written.
  return u.replace(/\b([a-z]+)\b/g, (word) => (UNITS[word] && PLURAL.has(UNITS[word]) ? UNITS[word] : word));
};

/** "can (28 oz)" for 2 → "cans (28 oz each)"; "small bunch" for 2 → "small bunches". One stays as it is. */
export function unit_label(unit: string, amount: number | null): string {
  if (!unit || amount === null || amount <= 1) return unit;
  let changed = false;
  const plural = unit.replace(/\b([a-z]+)\b/g, (word) => {
    if (changed || !PLURAL.has(word)) return word;
    changed = true;
    return /(?:ch|sh|x|s)$/.test(word) ? `${word}es` : `${word}s`;
  });
  return changed ? plural.replace(/\(([^)]*)\)/, (_m, size: string) => (/\beach\b/.test(size) ? `(${size})` : `(${size} each)`)) : unit;
}
/** "Roma tomato, diced (about 1 cup)" → "Roma tomato": the ingredient as the recipe wrote it, without its preparation. */
export const shopping_display_name = (item: string): string => ingredient_names(item)[0] ?? "";
/** "Onion, finely diced (about 1 cup)" → "onion": the name used to match the same ingredient across recipes. */
export const shopping_name = (item: string): string => shopping_display_name(item).toLowerCase();
const key_of = (name: string, unit: string) => `${name.toLowerCase()}|${unit}`;

// Ingredients counted by weight or volume, never one by one: "2 salt" is never written, so they are never made plural.
const UNCOUNTED = new Set(
  (
    "salt pepper rice garlic ginger cilantro parsley mint basil dill thyme oregano rosemary sage juice water oil sugar " +
    "flour cheese butter cream milk yogurt honey syrup vinegar sauce paste broth stock spinach lettuce ice soda tea " +
    "coffee wine beer rum gin vodka tequila whiskey bourbon brandy vermouth bitters chocolate cocoa"
  ).split(" "),
);
const IRREGULAR: Record<string, string> = {
  leaf: "leaves",
  half: "halves",
  loaf: "loaves",
  knife: "knives",
  tomato: "tomatoes",
  potato: "potatoes",
  mango: "mangoes",
};
/** "jalapeño" → "jalapeños", "lime wedge and lime wheel" → "lime wedges and lime wheels"; plural words stay as they are. */
export function plural_name(name: string): string {
  return name
    .split(/(\s+(?:and|or)\s+)/)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      const m = /^(.*?)([\p{L}'-]+)$/u.exec(part);
      if (!m) return part;
      const [, head, word] = m;
      const lower = word.toLowerCase();
      if (UNCOUNTED.has(lower) || /(?:s|ss)$/i.test(word)) return part;
      const plural = IRREGULAR[lower]
        ? word[0] + IRREGULAR[lower].slice(1)
        : /(?:ch|sh|x|z)$/i.test(word)
          ? `${word}es`
          : /[^aeiou]y$/i.test(word)
            ? `${word.slice(0, -1)}ies`
            : `${word}s`;
      return head + plural;
    })
    .join("");
}

/** An amount as a low and high end: "2" is 2 to 2, "1-2" or "1–2" is 1 to 2; null when it isn't a number. */
export function parse_amount(text: string): { low: number; high: number } | null {
  const t = text.trim();
  const range = /^(.+?)\s*[-–]\s*(.+)$/.exec(t);
  if (range) {
    const [low, high] = [parse_quantity(range[1]), parse_quantity(range[2])];
    if (low !== null && high !== null && high >= low) return { low, high };
  }
  const n = parse_quantity(t);
  return n === null ? null : { low: n, high: n };
}

/** One line as the list shows it: "1 1/2 cups rice", "2-4 jalapeño slices", "salt (a pinch)". */
export function shopping_label(item: ShoppingItem): string {
  const top = item.high ?? item.quantity;
  const amount =
    item.quantity === null
      ? ""
      : item.high !== undefined
        ? `${format_quantity(item.quantity)}-${format_quantity(item.high)}`
        : format_quantity(item.quantity);
  const unit = unit_label(item.unit, top);
  const name = item.label ?? item.name;
  // A count with no unit names the thing counted, so more than one is plural ("5 limes", not "5 lime").
  const shown = !item.unit && top !== null && top > 1 ? plural_name(name) : name;
  const main = [amount, unit, shown].filter(Boolean).join(" ");
  return item.extra.length ? `${main} (${item.extra.join(" + ")})` : main;
}

/**
 * Adds a recipe's ingredients to `items`, scaled to `servings`, combining an ingredient already on the list unticked.
 * Water and ice are never added; `skip` leaves out what the person already has (their pantry), and those are listed
 * in `skipped` so the screen can say so.
 */
export function add_recipe_to_list(
  items: ShoppingItem[],
  recipe: Recipe,
  {
    servings,
    new_id,
    skip,
    picked = false,
  }: { servings?: number; new_id: () => string; skip?: (item: string) => boolean; picked?: boolean },
  skipped: string[] = [],
): ShoppingItem[] {
  const factor = servings && recipe.servings ? servings / recipe.servings : 1;
  const next = items.map((i) => ({ ...i, extra: [...i.extra], from: [...i.from] }));
  for (const ingredient of recipe.ingredients) {
    if (always_on_hand(ingredient.item)) continue;
    if (skip?.(ingredient.item)) {
      const name = shopping_name(ingredient.item);
      if (name && !skipped.includes(name)) skipped.push(name);
      continue;
    }
    add_ingredient(next, ingredient, factor, recipe.title, new_id, picked);
  }
  return next;
}

/** "salt", "pepper", "parsley" → "salt, pepper and parsley". */
const join_names = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * The list entries one recipe line makes. A line naming several things to serve with ("salsa, guacamole and sour cream,
 * to serve") makes one entry each; with an amount shared by all of them, they stay together as written.
 */
export function shopping_entries({ amount, unit, item }: Ingredient): { label: string; amount: string; unit: string }[] {
  const names = ingredient_names(item);
  if (names.length > 1 && !amount.trim() && !unit.trim()) return names.map((label) => ({ label, amount: "", unit: "" }));
  return [{ label: join_names(names), amount, unit }];
}

function add_ingredient(
  items: ShoppingItem[],
  ingredient: Ingredient,
  factor: number,
  title: string,
  new_id: () => string,
  picked = false,
) {
  for (const entry of shopping_entries(ingredient)) add_entry(items, entry, factor, title, new_id, picked);
}

function add_entry(
  items: ShoppingItem[],
  { label, amount, unit }: { label: string; amount: string; unit: string },
  factor: number,
  title: string,
  new_id: () => string,
  picked = false,
) {
  const name = label.toLowerCase();
  if (!name) return;
  const u = shopping_unit(unit);
  const scaled = scale_amount(amount, factor).trim();
  const n = scaled ? parse_amount(scaled) : null;
  const existing = items.find((i) => !i.checked && key_of(i.name, i.unit) === key_of(name, u));
  if (existing) {
    if (n !== null) set_amount(existing, (existing.quantity ?? 0) + n.low, (existing.high ?? existing.quantity ?? 0) + n.high);
    else if (scaled && !existing.extra.includes(scaled)) existing.extra.push(scaled);
    if (!existing.from.includes(title)) existing.from.push(title);
    if (picked && !existing.picked?.includes(title)) existing.picked = [...(existing.picked ?? []), title];
    return;
  }
  const added: ShoppingItem = {
    id: new_id(),
    name,
    ...(label !== name ? { label } : {}),
    unit: u,
    quantity: null,
    extra: n === null && scaled ? [scaled] : [],
    checked: false,
    from: [title],
    ...(picked ? { picked: [title] } : {}),
  };
  if (n) set_amount(added, n.low, n.high);
  items.push(added);
}

/** Sets an item's total: a single number, or a range when the ends differ. */
function set_amount(item: ShoppingItem, low: number, high: number) {
  item.quantity = low;
  if (high > low) item.high = high;
  else delete item.high;
}

/** The list as plain text, for sharing or sending to someone doing the shopping. */
export function shopping_list_text(items: ShoppingItem[]): string {
  const left = items.filter((i) => !i.checked);
  return ["Shopping list", "", ...left.map((i) => `• ${shopping_label(i)}`)].join("\n");
}

function parse_items(v: unknown): ShoppingItem[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): ShoppingItem[] => {
    if (!x || typeof x !== "object") return [];
    const i = x as Record<string, unknown>;
    if (typeof i.id !== "string" || typeof i.name !== "string" || !i.name || typeof i.unit !== "string") return [];
    const quantity = typeof i.quantity === "number" && Number.isFinite(i.quantity) && i.quantity >= 0 ? i.quantity : null;
    const high = quantity !== null && typeof i.high === "number" && Number.isFinite(i.high) && i.high > quantity ? i.high : undefined;
    const strings = (s: unknown) => (Array.isArray(s) ? s.filter((t): t is string => typeof t === "string").slice(0, 20) : []);
    return [
      {
        id: i.id,
        name: i.name.slice(0, 200),
        ...(typeof i.label === "string" && i.label ? { label: i.label.slice(0, 200) } : {}),
        unit: i.unit.slice(0, 40),
        quantity,
        ...(high !== undefined ? { high } : {}),
        extra: strings(i.extra),
        checked: i.checked === true,
        from: strings(i.from),
        ...(strings(i.picked).length ? { picked: strings(i.picked) } : {}),
      },
    ];
  });
}

export const shopping_storage_name = (uid: string) => `mealsandmixers.shopping.v1.${encodeURIComponent(uid)}`;

/**
 * The list as stored: its items, and for each planned meal already added from the meal plan, the servings that are on
 * the list. Both are saved in one write, so a planned meal is never added twice, even after a failed or interrupted
 * save. (Lists saved before this was kept are a plain array of items.)
 */
type Planned = Record<string, number>;
type Stored = { items: ShoppingItem[]; planned: Planned };
const MAX_PLANNED = 300;

function parse_planned(v: unknown): Planned {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>)
      .filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0 && e[0].length <= 80)
      .slice(-MAX_PLANNED),
  );
}
function parse_stored(v: unknown): Stored {
  if (Array.isArray(v)) return { items: parse_items(v), planned: {} };
  if (!v || typeof v !== "object") return { items: [], planned: {} };
  const o = v as Record<string, unknown>;
  return { items: parse_items(o.items), planned: parse_planned(o.planned) };
}

/** What adding the week's planned meals did, for the screen to say. */
/**
 * `review`: ingredients a recipe screen had already put on the list for a planned recipe. They are kept as they are,
 * not added again, and the person is asked to check their amounts.
 */
export type PlannedResult = {
  items: ShoppingItem[];
  skipped: string[];
  added: number;
  already: number;
  covered: number;
  review: string[];
};

const matches_entry = (i: ShoppingItem, e: { label: string; unit: string }) =>
  !i.checked && i.name.toLowerCase() === e.label.toLowerCase() && i.unit === shopping_unit(e.unit);

/**
 * Whether a recipe line's entries are already on the list, not yet ticked, for the recipe called `title`. With
 * `picked`, only entries that recipe's screen added count.
 */
export function on_list_for(items: ShoppingItem[], ingredient: Ingredient, title: string, { picked = false } = {}): boolean {
  const entries = shopping_entries(ingredient);
  return (
    entries.length > 0 &&
    entries.every((e) => items.some((i) => matches_entry(i, e) && (picked ? !!i.picked?.includes(title) : i.from.includes(title))))
  );
}

/** One account's shopping list on this phone. Changes run one at a time, so quick taps never undo each other. */
export function create_shopping_list(storage: KeyValueStorage, uid: string, { new_id = random_id }: { new_id?: () => string } = {}) {
  const name = shopping_storage_name(uid);
  let queue: Promise<unknown> = Promise.resolve();
  const one_at_a_time = <T>(change: () => Promise<T>): Promise<T> => {
    const run = queue.then(change);
    queue = run.catch(() => undefined);
    return run;
  };
  async function read(): Promise<Stored> {
    // A failed read is passed on, so a change stops instead of saving over the stored data; only data that can't be
    // parsed (damaged) is read as empty.
    const raw = await storage.getItem(name);
    try {
      return parse_stored(JSON.parse(raw ?? "[]"));
    } catch {
      return { items: [], planned: {} };
    }
  }
  const change_stored = (fn: (stored: Stored) => Stored) =>
    one_at_a_time(async () => {
      const stored = await read();
      const next = fn(stored);
      // Checked before saving: a recipe that doesn't fit adds nothing, rather than some of its ingredients.
      if (next.items.length > MAX_ITEMS && next.items.length > stored.items.length) throw new ShoppingListFullError();
      await storage.setItem(name, JSON.stringify(next));
      return next;
    });
  const change = async (fn: (items: ShoppingItem[]) => ShoppingItem[]) =>
    (await change_stored((stored) => ({ ...stored, items: fn(stored.items) }))).items;
  return {
    list: async () => (await one_at_a_time(read)).items,
    /** How many planned meals are remembered as already added (each is skipped by `add_planned` until the list is cleared). */
    planned_meals: async () => Object.keys((await one_at_a_time(read)).planned).length,
    /**
     * Adds the meal plan's recipes for the week. Each planned meal is added once: a meal already on the list adds
     * nothing again (tapping twice, coming back later, or after planning one more meal), and one whose servings went
     * up adds only the extra servings. `skip` leaves out what the person has. A meal that puts nothing on the list
     * (the pantry has all of it) is `covered` and not remembered, so it is looked at again next time. Clearing the
     * list starts again.
     */
    add_planned(
      entries: { id: string; recipe: Recipe; servings?: number }[],
      { skip }: { skip?: (item: string) => boolean } = {},
    ): Promise<PlannedResult> {
      const skipped: string[] = [];
      const review: string[] = [];
      let added = 0;
      let already = 0;
      let covered = 0;
      return change_stored((stored) => {
        const planned = { ...stored.planned };
        let items = stored.items;
        for (const e of entries) {
          const want = e.servings ?? (e.recipe.servings || 1);
          const had = planned[e.id] ?? 0;
          if (want <= had) {
            already += 1;
            continue;
          }
          // The first time, ingredients the recipe screen already put on the list for this recipe stay as they are
          // rather than doubling; the person checks their amounts.
          const title = e.recipe.title;
          const reviewed: Ingredient[] = [];
          const recipe =
            had === 0
              ? {
                  ...e.recipe,
                  ingredients: e.recipe.ingredients.filter((ingredient) => {
                    if (!on_list_for(items, ingredient, title, { picked: true })) return true;
                    reviewed.push(ingredient);
                    const name = shopping_name(ingredient.item);
                    if (name && !review.includes(name)) review.push(name);
                    return false;
                  }),
                }
              : e.recipe;
          // Matched to this planned meal once, so the same recipe planned again later is added in full.
          if (reviewed.length) {
            const entries = reviewed.flatMap(shopping_entries);
            items = items.map((i) =>
              i.picked?.includes(title) && entries.some((en) => matches_entry(i, en))
                ? { ...i, picked: i.picked.filter((t) => t !== title) }
                : i,
            );
          }
          // Scaled to the servings not yet on the list (all of them the first time).
          const next = add_recipe_to_list(items, recipe, { servings: want - had, new_id, skip }, skipped);
          if (JSON.stringify(next) === JSON.stringify(items)) {
            // Everything was already on the list from the recipe screen: remembered as added, not "covered" by the pantry.
            if (recipe.ingredients.length < e.recipe.ingredients.length) {
              planned[e.id] = want;
              already += 1;
            } else covered += 1;
            continue;
          }
          items = next;
          planned[e.id] = want;
          added += 1;
        }
        const kept = Object.entries(planned).slice(-MAX_PLANNED);
        return { items, planned: Object.fromEntries(kept) };
      }).then((next) => ({ items: next.items, skipped, added, already, covered, review }));
    },
    /** Adds recipes' ingredients; `skip` leaves out what the person has. Returns the list and what was left out. */
    async add_recipes(
      recipes: { recipe: Recipe; servings?: number }[],
      { skip }: { skip?: (item: string) => boolean } = {},
    ): Promise<{ items: ShoppingItem[]; skipped: string[] }> {
      const skipped: string[] = [];
      const items = await change((list) =>
        recipes.reduce((acc, r) => add_recipe_to_list(acc, r.recipe, { servings: r.servings, new_id, skip }, skipped), list),
      );
      return { items, skipped };
    },
    /** Adds only some of a recipe's ingredients (its missing ones), as the recipe lists them. */
    add_ingredients: (ingredients: Ingredient[], title: string) =>
      change((items) => add_recipe_to_list(items, { title, servings: 1, ingredients } as Recipe, { new_id })),
    /**
     * Adds a recipe's missing ingredients once: one already on the list for this recipe (same name and unit, not yet
     * ticked) is not added again, so a second tap, or coming back later, never doubles it. Once it is ticked off (bought),
     * adding it again is a new purchase. Returns the names added and those already on the list.
     */
    async add_missing(
      ingredients: Ingredient[],
      title: string,
      { servings, recipe_servings = 1 }: { servings?: number; recipe_servings?: number } = {},
    ): Promise<{ items: ShoppingItem[]; added: string[]; already: string[] }> {
      let added: string[] = [];
      let already: string[] = [];
      const items = await change((list) => {
        added = [];
        already = [];
        const fresh = ingredients.filter((ingredient) => {
          const name = shopping_entries(ingredient)
            .map((e) => e.label.toLowerCase())
            .join(", ");
          if (!name || always_on_hand(ingredient.item)) return false;
          const on_list = on_list_for(list, ingredient, title);
          const names = on_list ? already : added;
          if (!names.includes(name)) names.push(name);
          return !on_list;
        });
        return fresh.length
          ? add_recipe_to_list(list, { title, servings: recipe_servings, ingredients: fresh } as Recipe, { new_id, servings, picked: true })
          : list;
      });
      return { items, added, already };
    },
    /**
     * Puts back an item just removed (Undo), as it was and where it was. An item with its id already on the list is
     * never added a second time.
     */
    restore: (item: ShoppingItem, index: number) =>
      change((items) => {
        if (items.some((i) => i.id === item.id)) return items;
        const at = Math.max(0, Math.min(index, items.length));
        return [...items.slice(0, at), { ...item, extra: [...item.extra], from: [...item.from] }, ...items.slice(at)];
      }),
    /** Adds a typed item. One already on the list and not yet ticked isn't added twice. */
    add_item: (text: string) =>
      change((items) => {
        const t = text.replace(/\s+/g, " ").trim().slice(0, 120);
        if (!t || items.some((i) => !i.checked && i.name.toLowerCase() === t.toLowerCase() && !i.unit && i.quantity === null)) return items;
        return [...items, { id: new_id(), name: t, unit: "", quantity: null, extra: [], checked: false, from: [] }];
      }),
    /** Changes an item's name, amount and unit. An amount that isn't a number ("a handful") is kept as written. */
    update: (id: string, input: { name: string; amount: string; unit: string }) =>
      change((items) => {
        const name = input.name.replace(/\s+/g, " ").trim().slice(0, 120);
        if (!name) throw new Error("Type an item.");
        const amount = input.amount.trim().slice(0, 40);
        const parsed = amount ? parse_amount(amount) : null;
        return items.map((i) => {
          if (i.id !== id) return i;
          // A typed name is shown as typed, so the recipe's spelling of the old name no longer applies.
          const { high: _old, label: _label, ...rest } = i;
          const edited: ShoppingItem = {
            ...rest,
            name,
            unit: shopping_unit(input.unit).slice(0, 40),
            quantity: null,
            extra: !parsed && amount ? [amount] : [],
          };
          if (parsed) set_amount(edited, parsed.low, parsed.high);
          return edited;
        });
      }),
    toggle: (id: string) => change((items) => items.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i))),
    remove: (id: string) => change((items) => items.filter((i) => i.id !== id)),
    clear_checked: () => change((items) => items.filter((i) => !i.checked)),
    /** Empties the list; planned meals can then be added again. */
    clear_all: async () => (await change_stored(() => ({ items: [], planned: {} }))).items,
  };
}

export type ShoppingList = ReturnType<typeof create_shopping_list>;

function random_id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
