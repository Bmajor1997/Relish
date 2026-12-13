// The shopping list (Premium): ingredients from saved or planned recipes, with the same ingredient in the same unit
// added together ("1 cup rice" and "1/2 cup rice" make "1 1/2 cups rice"). Kept on the phone for each account.
import type { KeyValueStorage } from "../saved/savedRecipes";
import { format_quantity, parse_quantity, parse_range, scale_amount } from "../recipes/scale";
import type { Ingredient, Recipe } from "../recipes/types";
import { always_on_hand } from "./ingredientNames";
import { one_at_a_time_for } from "../saved/keyQueue";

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
};
const PLURAL = new Set(["cup", "clove", "can"]);

export const shopping_unit = (unit: string): string => {
  const u = unit.trim().toLowerCase().replace(/\.$/, "");
  return UNITS[u] ?? u;
};
// Words that only describe the cut, written before a comma ("boneless, skinless chicken thighs"): not a name on their own.
const CUT_WORDS = /^(?:boneless|skinless|bone-in|skin-on)$/i;
// How an ingredient is prepared ("peeled, deveined raw shrimp", "shrimp, peeled"): a note, never the item's name. A part
// made only of these words is left out of the name; a part after the name is dropped as before.
const PREP_WORD =
  /^(?:peeled|deveined|chopped|diced|minced|sliced|divided|grated|shredded|crushed|trimmed|halved|quartered|rinsed|drained|softened|melted|cubed|julienned|seeded|cored|pitted|zested|juiced|thawed|beaten|toasted|patted|cleaned|scrubbed|stemmed|torn|finely|roughly|coarsely|thinly|freshly|lightly|very|and|or|plus|more|optional)$/i;
const PREP_PHRASE = /\b(?:to taste|as needed|at room temperature|room temperature|for garnish|for serving|to serve|optional)\b.*$/i;
const only_prep = (part: string) => {
  const words = part.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((word) => PREP_WORD.test(word));
};

const strip_leading_prep = (part: string) => {
  const words = part.split(" ");
  while (words.length > 1 && PREP_WORD.test(words[0])) words.shift();
  return words.join(" ");
};

/**
 * "Roma tomato, diced (about 1 cup)" → "Roma tomato": the ingredient as the recipe wrote it, without its preparation.
 * "boneless, skinless chicken thighs, cut into pieces" → "boneless skinless chicken thighs": a part that is only a cut
 * word joins the next part, so the name keeps its noun. "peeled, deveined raw shrimp" → "raw shrimp": a part that is only
 * preparation is a note, never the name. "salt to taste" → "salt".
 */
export const shopping_display_name = (item: string): string => {
  const parts = item
    .replace(/\([^)]*\)/g, " ")
    .split(/,|;|\bfor serving\b|\bto serve\b/i)
    .map((part) => part.replace(PREP_PHRASE, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const words: string[] = [];
  let at = 0;
  // Leading parts that are only preparation ("peeled", "peeled, deveined") are skipped, unless nothing else is left.
  while (at < parts.length - 1 && only_prep(parts[at])) at += 1;
  // …and the list of preparations can run on into the name: "peeled, deveined raw shrimp".
  if (at > 0) parts[at] = strip_leading_prep(parts[at]);
  for (const part of parts.slice(at)) {
    words.push(part);
    if (!CUT_WORDS.test(part)) break;
  }
  return words.join(" ").replace(/\s+/g, " ").trim();
};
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

/**
 * An amount as a low and high end: "2" is 2 to 2; "1-2", "1–2" or "1 to 2" is 1 to 2. It uses the same range reader
 * as scaling, so a recipe's "6 to 8" adds up across planned meals instead of being kept once as text. Null when it
 * isn't a number.
 */
export function parse_amount(text: string): { low: number; high: number } | null {
  const t = text.trim();
  const range = parse_range(t);
  if (range && range.high >= range.low) return range;
  const n = parse_quantity(t);
  return n === null ? null : { low: n, high: n };
}

/** Quantity-only column, independent of the ingredient's singular or plural name. */
export function shopping_amount(item: ShoppingItem): string {
  const top = item.high ?? item.quantity;
  const amount =
    item.quantity === null
      ? ""
      : item.high !== undefined
        ? `${format_quantity(item.quantity)}-${format_quantity(item.high)}`
        : format_quantity(item.quantity);
  const unit = item.unit && top !== null && top > 1 && PLURAL.has(item.unit) ? `${item.unit}s` : item.unit;
  return [amount, unit, item.extra.length ? `(${item.extra.join(" + ")})` : ""].filter(Boolean).join(" ");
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
  const unit = item.unit && top !== null && top > 1 && PLURAL.has(item.unit) ? `${item.unit}s` : item.unit;
  const name = item.label ?? item.name;
  // A count with no unit names the thing counted, so more than one is plural ("5 limes", not "5 lime").
  const shown = !item.unit && top !== null && top > 1 ? plural_name(name) : name;
  const main = [amount, unit, shown].filter(Boolean).join(" ");
  return item.extra.length ? `${main} (${item.extra.join(" + ")})` : main;
}

const FRACTION_GLYPHS: Record<string, string> = { "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾", "1/8": "⅛" };
/** "1 1/2 lb" → "1½ lb", "3/4 tsp" → "¾ tsp": for display only (stored amounts, merging and sharing keep "1 1/2"). */
export function with_fraction_glyphs(text: string): string {
  return text.replace(/(?:(\d+) )?\b(\d)\/(\d)\b/g, (whole_match, whole: string | undefined, top: string, bottom: string) => {
    const glyph = FRACTION_GLYPHS[`${top}/${bottom}`];
    return glyph ? `${whole ?? ""}${glyph}` : whole_match;
  });
}

const FRACTION_WORDS: Record<string, { alone: string; after: string; of_a: string }> = {
  "1/2": { alone: "a half", after: "a half", of_a: "half a" },
  "1/3": { alone: "a third", after: "a third", of_a: "a third of a" },
  "2/3": { alone: "two thirds", after: "two thirds", of_a: "two thirds of a" },
  "1/4": { alone: "a quarter", after: "a quarter", of_a: "a quarter of a" },
  "3/4": { alone: "three quarters", after: "three quarters", of_a: "three quarters of a" },
  "1/8": { alone: "an eighth", after: "an eighth", of_a: "an eighth of a" },
};
const SPOKEN_UNITS: Record<string, [string, string]> = {
  tsp: ["teaspoon", "teaspoons"],
  tbsp: ["tablespoon", "tablespoons"],
  oz: ["ounce", "ounces"],
  lb: ["pound", "pounds"],
  g: ["gram", "grams"],
  kg: ["kilogram", "kilograms"],
  ml: ["milliliter", "milliliters"],
  l: ["liter", "liters"],
  cup: ["cup", "cups"],
  clove: ["clove", "cloves"],
  can: ["can", "cans"],
};
function spoken_unit(unit: string, many: boolean) {
  const known = SPOKEN_UNITS[unit];
  return known ? known[many ? 1 : 0] : unit;
}
/** One number as words for a screen reader: 1.5 → "1 and a half", 0.75 → "three quarters". */
function spoken_number(value: number): { words: string; fraction_only: string | null } {
  const text = format_quantity(value);
  const [whole, fraction] = !text.includes("/") ? [text, ""] : text.includes(" ") ? text.split(" ") : ["", text];
  const words = fraction ? FRACTION_WORDS[fraction] : undefined;
  if (!fraction) return { words: whole, fraction_only: null };
  if (!words) return { words: [whole, fraction].filter(Boolean).join(" "), fraction_only: null };
  if (!whole) return { words: words.alone, fraction_only: fraction };
  return { words: `${whole} and ${words.after}`, fraction_only: null };
}
/** The amount as a screen reader says it: "1 and a half pounds", "three quarters of a teaspoon", "2 to 4 cups". */
export function spoken_amount(item: ShoppingItem): string {
  const extra = item.extra.length ? item.extra.join(" plus ") : "";
  if (item.quantity === null) return extra;
  const top = item.high ?? item.quantity;
  let amount: string;
  if (item.high !== undefined) {
    amount = `${spoken_number(item.quantity).words} to ${spoken_number(item.high).words}`;
    if (item.unit) amount += ` ${spoken_unit(item.unit, top > 1)}`;
  } else {
    const n = spoken_number(item.quantity);
    const of_a = n.fraction_only ? FRACTION_WORDS[n.fraction_only]?.of_a : undefined;
    amount =
      item.unit && of_a
        ? `${of_a} ${spoken_unit(item.unit, false)}`
        : [n.words, item.unit ? spoken_unit(item.unit, top > 1) : ""].filter(Boolean).join(" ");
  }
  return extra ? `${amount}, plus ${extra}` : amount;
}
/** The whole item as a screen reader says it: "1 and a half pounds shrimp", "half a cup rice". */
export function spoken_label(item: ShoppingItem): string {
  const name = item.label ?? item.name;
  const top = item.high ?? item.quantity;
  const shown = !item.unit && top !== null && top > 1 ? plural_name(name) : name;
  // An amount that isn't a number reads after the name: "salt, a pinch".
  if (item.quantity === null) return item.extra.length ? `${shown}, ${spoken_amount(item)}` : shown;
  return [spoken_amount(item), shown].filter(Boolean).join(" ");
}

/**
 * Adds a recipe's ingredients to `items`, scaled to `servings`, combining an ingredient already on the list unticked.
 * Water and ice are never added; `skip` leaves out what the person already has (their pantry), and those are listed
 * in `skipped` so the screen can say so.
 */
export function add_recipe_to_list(
  items: ShoppingItem[],
  recipe: Recipe,
  { servings, new_id, skip }: { servings?: number; new_id: () => string; skip?: (item: string) => boolean },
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
    add_ingredient(next, ingredient, factor, recipe.title, new_id);
  }
  return next;
}

function add_ingredient(items: ShoppingItem[], { amount, unit, item }: Ingredient, factor: number, title: string, new_id: () => string) {
  const label = shopping_display_name(item);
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
export type PlannedResult = { items: ShoppingItem[]; skipped: string[]; added: number; already: number; covered: number };

type Listener = (items: ShoppingItem[]) => void;
const all_listeners = new WeakMap<object, Map<string, Set<Listener>>>();
function listeners_for(storage: object, key: string): Set<Listener> {
  let by_key = all_listeners.get(storage);
  if (!by_key) {
    by_key = new Map();
    all_listeners.set(storage, by_key);
  }
  let set = by_key.get(key);
  if (!set) {
    set = new Set();
    by_key.set(key, set);
  }
  return set;
}

/** One account's shopping list on this phone. Changes run one at a time, so quick taps never undo each other. */
export function create_shopping_list(storage: KeyValueStorage, uid: string, { new_id = random_id }: { new_id?: () => string } = {}) {
  const name = shopping_storage_name(uid);
  // Shared with every other store object for this account's list (see keyQueue.ts).
  const one_at_a_time = one_at_a_time_for(storage, name);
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
  // Told about every saved change (an item added, ticked or removed anywhere), so the Kitchen tab's badge keeps up.
  // Shared like the queue, so a change finished by an earlier store object for this account still reaches the badge.
  const listeners = listeners_for(storage, name);
  const change_stored = (fn: (stored: Stored) => Stored) =>
    one_at_a_time(async () => {
      const stored = await read();
      const next = fn(stored);
      // Checked before saving: a recipe that doesn't fit adds nothing, rather than some of its ingredients.
      if (next.items.length > MAX_ITEMS && next.items.length > stored.items.length) throw new ShoppingListFullError();
      await storage.setItem(name, JSON.stringify(next));
      for (const listener of listeners) listener(next.items);
      return next;
    });
  const change = async (fn: (items: ShoppingItem[]) => ShoppingItem[]) =>
    (await change_stored((stored) => ({ ...stored, items: fn(stored.items) }))).items;
  return {
    list: async () => (await one_at_a_time(read)).items,
    /** Calls `listener` with the list after each saved change; returns a function that stops it. */
    subscribe(listener: (items: ShoppingItem[]) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** How many planned meals are remembered as already added (each is skipped by `add_planned` until the list is cleared). */
    planned_meals: async () => Object.keys((await one_at_a_time(read)).planned).length,
    /** Servings of each planned meal already on the list, by plan entry id. */
    planned_on_list: async (): Promise<Record<string, number>> => ({ ...(await one_at_a_time(read)).planned }),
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
          // Scaled to the servings not yet on the list (all of them the first time).
          const next = add_recipe_to_list(items, e.recipe, { servings: want - had, new_id, skip }, skipped);
          if (JSON.stringify(next) === JSON.stringify(items)) {
            covered += 1;
            continue;
          }
          items = next;
          planned[e.id] = want;
          added += 1;
        }
        const kept = Object.entries(planned).slice(-MAX_PLANNED);
        return { items, planned: Object.fromEntries(kept) };
      }).then((next) => ({ items: next.items, skipped, added, already, covered }));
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
          const name = shopping_name(ingredient.item);
          if (!name || always_on_hand(ingredient.item)) return false;
          const unit = shopping_unit(ingredient.unit);
          const on_list = list.some((i) => !i.checked && i.name.toLowerCase() === name && i.unit === unit && i.from.includes(title));
          const names = on_list ? already : added;
          if (!names.includes(name)) names.push(name);
          return !on_list;
        });
        return fresh.length
          ? add_recipe_to_list(list, { title, servings: recipe_servings, ingredients: fresh } as Recipe, { new_id, servings })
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
    /** Checks or unchecks every item ("Check all", "Uncheck all"). */
    set_all_checked: (checked: boolean) => change((items) => items.map((i) => (i.checked === checked ? i : { ...i, checked }))),
    /**
     * Removes the checked items ("Remove" in the selection bar). Returns the new list and each removed item with where it
     * was, so Undo puts them all back exactly.
     */
    async remove_checked(): Promise<{ items: ShoppingItem[]; removed: { item: ShoppingItem; index: number }[] }> {
      let removed: { item: ShoppingItem; index: number }[] = [];
      const items = await change((list) => {
        removed = list.flatMap((item, index) => (item.checked ? [{ item, index }] : []));
        return list.filter((i) => !i.checked);
      });
      return { items, removed };
    },
    /** Puts back several removed items where they were (Undo after "Remove"), in their original order. */
    restore_many: (entries: { item: ShoppingItem; index: number }[]) =>
      change((items) => {
        let next = items;
        for (const { item, index } of [...entries].sort((a, b) => a.index - b.index)) {
          if (next.some((i) => i.id === item.id)) continue;
          const at = Math.max(0, Math.min(index, next.length));
          next = [...next.slice(0, at), { ...item, extra: [...item.extra], from: [...item.from] }, ...next.slice(at)];
        }
        return next;
      }),
    remove: (id: string) => change((items) => items.filter((i) => i.id !== id)),
    clear_checked: () => change((items) => items.filter((i) => !i.checked)),
    /** Clear only the repeat-addition record, and only while the list is still empty.
     * Recheck inside the serialized mutation so a concurrent addition cannot be doubled or removed. */
    reset_planned_additions: async () =>
      (await change_stored((stored) => (stored.items.length ? stored : { ...stored, planned: {} }))).items,
    /** Empties the list; planned meals can then be added again. */
    clear_all: async () => (await change_stored(() => ({ items: [], planned: {} }))).items,
  };
}

export type ShoppingList = ReturnType<typeof create_shopping_list>;

function random_id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
