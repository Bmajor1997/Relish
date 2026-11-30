// "Related" at the bottom of a recipe: other bundled meals and cocktails that go with the one on screen. Worked out
// on the phone from the bundled recipes (no AI, no cost), in this order:
// 1. Reviewed groups (RELATED_GROUPS): versions of the same drink or dish, linked both ways.
// 2. Reviewed meal-and-drink pairings (the same ones as Home's "Tonight's pick"), so a meal can show a cocktail and
//    a cocktail a meal.
// 3. Close matches of the same kind: recipes that share their key ingredients (a cocktail's spirit and citrus, a
//    meal's main protein, grain and vegetables). Rare shared ingredients count for more than common ones, seasonings
//    and staples don't count, and a weak match is left out rather than padding the list.
// Never inferred from a photo, and never used to merge or change catalog records.
import recipes from "./collection.json";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { ALL_PAIRINGS } from "./shelves";

// Reviewed relationships.
export const RELATED_GROUPS: readonly (readonly string[])[] = [
  ["margarita", "grand-margarita", "tommy-s-margarita", "mango-chile-margarita"],
  ["tom-collins", "john-collins", "blueberry-lemon-gin-collins", "pear-green-tea-gin-collins"],
  ["daiquiri", "hemingway-daiquiri", "dons-special-daiquiri"],
  ["shakshuka", "chickpea-spinach-shakshuka"],
  ["mushroom-risotto", "green-pea-spinach-risotto"],
  ["chili-con-carne", "sweet-potato-kale-black-bean-chili", "roasted-red-pepper-turkey-chili"],
];

/** The most Related shows: enough to browse, short enough to stay below the recipe. */
export const MAX_RELATED = 6;
/** How alike two recipes must be (0 to 1) to count as a close match. */
export const MIN_MATCH = { cocktail: 0.3, meal: 0.34 } as const;

// A cocktail's base spirit family. Two cocktails with base spirits from different families (a bourbon Old Fashioned
// and a vodka Cosmopolitan) are never a close match, however much else they share.
const SPIRITS: Record<string, string> = {
  bourbon: "whiskey",
  rye: "whiskey",
  whiskey: "whiskey",
  whisky: "whiskey",
  scotch: "whiskey",
  gin: "gin",
  genever: "gin",
  rum: "rum",
  rhum: "rum",
  cachaça: "rum",
  cachaca: "rum",
  tequila: "agave",
  mezcal: "agave",
  vodka: "vodka",
  brandy: "brandy",
  cognac: "brandy",
  armagnac: "brandy",
  calvado: "brandy",
  pisco: "brandy",
  applejack: "brandy",
};

type Bundled = { ingredients: { item: string }[] };
const RECIPES = recipes as unknown as Record<string, Bundled>;

// Words that say how an ingredient is bought or cut, or that nearly every recipe has.
const IGNORE = new Set(
  (
    "fresh freshly large small medium chopped minced diced sliced thinly finely roughly ground whole dried crushed peeled " +
    "boneless skinless cut into pieces piece about plus more extra virgin divided optional cold hot warm room temperature " +
    "cup cups tbsp tsp ounce ounces pound pounds the and for of to or with in a an your good quality homemade store bought " +
    "salt pepper black kosher sea water ice oil olive vegetable neutral canola sugar granulated garlic clove cloves onion " +
    "onions yellow white red green juice juiced zest wedge wedges wheel twist slice slices garnish serving serve leaves " +
    "sprig sprigs stock broth butter unsalted flour baking powder soda cubes cube"
  ).split(" "),
);

/** An ingredient's key words: "2 boneless chicken thighs, cut up" → chicken, thigh. */
export function key_words(item: string): string[] {
  const head = item.toLowerCase().split(/,|\(| or /)[0];
  return head
    .replace(/[^a-zà-ÿ' -]/g, " ")
    .split(/[\s-]+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length > 2 && !IGNORE.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

// The index is built the first time it is needed, and again if the collection changes (tests add dishes).
let built_for = -1;
const by_id = new Map<string, CollectionDish>();
const words_of = new Map<string, Set<string>>();
const spirits_of = new Map<string, Set<string>>();
// How rare each word is among recipes of the same kind: shared rare words mean more than shared common ones.
const rarity = { meal: new Map<string, number>(), cocktail: new Map<string, number>() };
const cache = new Map<string, CollectionDish[]>();

function build_index() {
  if (built_for === COLLECTION.length) return;
  built_for = COLLECTION.length;
  for (const m of [by_id, words_of, spirits_of, rarity.meal, rarity.cocktail, cache]) m.clear();
  for (const dish of COLLECTION) {
    by_id.set(dish.id, dish);
    const r = RECIPES[dish.id];
    if (!r) continue;
    const words = new Set(r.ingredients.flatMap((i) => key_words(i.item)));
    words_of.set(dish.id, words);
    if (dish.kind === "cocktail") spirits_of.set(dish.id, new Set([...words].flatMap((w) => (SPIRITS[w] ? [SPIRITS[w]] : []))));
  }
  for (const kind of ["meal", "cocktail"] as const) {
    const dishes = COLLECTION.filter((d) => d.kind === kind && words_of.has(d.id));
    const counts = new Map<string, number>();
    for (const d of dishes) for (const w of words_of.get(d.id)!) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const [w, n] of counts) rarity[kind].set(w, Math.log((dishes.length + 1) / n));
  }
}

/** False when both cocktails have a base spirit and none of their spirit families match. */
function same_spirit(a: string, b: string): boolean {
  const sa = spirits_of.get(a);
  const sb = spirits_of.get(b);
  if (!sa?.size || !sb?.size) return true;
  return [...sa].some((s) => sb.has(s));
}
/** How alike two recipes of the same kind are, from 0 (nothing key in common) to 1 (the same key ingredients). */
export function likeness(a: CollectionDish, b: CollectionDish): number {
  if (a.kind !== b.kind) return 0;
  build_index();
  const wa = words_of.get(a.id);
  const wb = words_of.get(b.id);
  if (!wa || !wb) return 0;
  if (a.kind === "cocktail" && !same_spirit(a.id, b.id)) return 0;
  const weight = rarity[a.kind];
  const total = (ws: Set<string>) => [...ws].reduce((sum, w) => sum + (weight.get(w) ?? 0) ** 2, 0);
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += (weight.get(w) ?? 0) ** 2;
  const scale = Math.sqrt(total(wa) * total(wb));
  return scale ? shared / scale : 0;
}

/** The recipes in a bundled dish's Related section, best first; empty for anything not in the collection. */
export function related_dishes(id: string | undefined): CollectionDish[] {
  if (!id) return [];
  build_index();
  const source = by_id.get(id);
  if (!source) return [];
  const kept = cache.get(id);
  if (kept) return kept;
  const out: CollectionDish[] = [];
  const add = (dish: CollectionDish | undefined) => {
    if (dish && dish.id !== id && !out.some((d) => d.id === dish.id) && out.length < MAX_RELATED) out.push(dish);
  };
  for (const group of RELATED_GROUPS) if (group.includes(id)) for (const other of group) add(by_id.get(other));
  for (const p of ALL_PAIRINGS) {
    if (p.meal.id === id) add(p.drink);
    if (p.drink.id === id) add(p.meal);
  }
  const close = COLLECTION.filter((d) => d.kind === source.kind && d.id !== id)
    .map((d) => ({ d, score: likeness(source, d) }))
    .filter((m) => m.score >= MIN_MATCH[source.kind])
    .sort((x, y) => y.score - x.score || x.d.name.localeCompare(y.d.name));
  for (const m of close) add(m.d);
  cache.set(id, out);
  return out;
}
