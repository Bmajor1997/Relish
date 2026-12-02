// "Related" at the bottom of a recipe: other bundled meals and cocktails that go with the one on screen. Worked out
// on the phone from the bundled recipes (no AI, no cost), in this order:
// 1. The recipe's family (families.ts): other versions of the same drink or dish, up to FAMILY_IN_RELATED of them,
//    nearest in the family's order first. The recipe page's family switcher lists the whole family.
// 2. Reviewed meal-and-drink pairings (the same ones as Home's "Tonight's pick"), so a meal can show a cocktail and
//    a cocktail a meal.
// 3. Close matches of the same kind: recipes that share their key ingredients (a cocktail's spirit and citrus, a
//    meal's main protein, grain and vegetables). Rare shared ingredients count for more than common ones, and
//    seasonings and staples don't count.
// 4. If that leaves fewer than MIN_RELATED, the next most alike recipes of the same kind, so the row always has
//    several to swipe through. Cocktails still never cross base spirits.
// Never inferred from a photo, and never used to merge or change catalog records.
import recipes from "./collection.json";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { parse_quantity } from "./scale";
import { family_members, family_of } from "./families";
import { ALL_PAIRINGS } from "./shelves";

/** How many of a recipe's own family Related shows, so pairings and similar recipes still get room. */
export const FAMILY_IN_RELATED = 5;

/** Related is a row to swipe through: at least MIN_RELATED when the collection has them, at most MAX_RELATED. */
export const MIN_RELATED = 6;
export const MAX_RELATED = 10;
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

type Bundled = { servings: number; ingredients: { amount: string; unit: string; item: string }[] };

// Desserts and sweet breakfasts only match each other, and savory dishes only each other: tiramisu and a fish stew
// share coconut or cream, not a place on the table. Sweet means some sugar, honey, chocolate and the like, and none
// of the things that make a dish savory (sweet-and-sour pork has sugar, but also garlic and soy sauce).
const SWEET_ITEM = /\b(?:sugar|honey|maple syrup|agave|molasses|syrup|condensed milk|chocolate|cocoa|confectioners|icing|jam|caramel)\b/i;
const SAVORY_ITEM =
  /\b(?:onions?|garlic|shallots?|scallions?|leeks?|chicken|beef|pork|lamb|turkey|duck|bacon|ham|sausages?|fish|salmon|tuna|cod|shrimp|prawns?|crab|clams?|mussels?|anchov\w*|soy sauce|fish sauce|tamari|miso|broth|stock|bouillon|chil(?:e|i|li)e?s?|cumin|black pepper|curry|cheddar|parmesan|mozzarella|feta|tofu|beans?|lentils?|chickpeas?|rice\b(?! flour))\b/i;
function sweet_tbsp_per_serving(r: Bundled): number {
  let tbsp = 0;
  for (const i of r.ingredients) {
    if (!SWEET_ITEM.test(i.item)) continue;
    const n = parse_quantity(i.amount.split(/\s*[-–]\s*|\s+to\s+/).pop() ?? "");
    const u = i.unit.toLowerCase();
    if (n === null) continue;
    if (u.startsWith("cup")) tbsp += n * 16;
    else if (u.startsWith("tbsp") || u.startsWith("tablespoon")) tbsp += n;
    else if (u.startsWith("tsp") || u.startsWith("teaspoon")) tbsp += n / 3;
    else if (/^(?:oz|ounces?)$/.test(u)) tbsp += n * 2;
  }
  return tbsp / Math.max(1, r.servings || 1);
}
/** A sweet dish: at least 1/2 tablespoon of sweetener a serving, and nothing savory. */
const is_sweet = (r: Bundled) => sweet_tbsp_per_serving(r) >= 0.5 && !r.ingredients.some((i) => SAVORY_ITEM.test(i.item));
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
const sweet = new Set<string>();
// How rare each word is among recipes of the same kind: shared rare words mean more than shared common ones.
const rarity = { meal: new Map<string, number>(), cocktail: new Map<string, number>() };
const cache = new Map<string, CollectionDish[]>();

function build_index() {
  if (built_for === COLLECTION.length) return;
  built_for = COLLECTION.length;
  for (const m of [by_id, words_of, spirits_of, rarity.meal, rarity.cocktail, cache, sweet]) m.clear();
  for (const dish of COLLECTION) {
    by_id.set(dish.id, dish);
    const r = RECIPES[dish.id];
    if (!r) continue;
    const words = new Set(r.ingredients.flatMap((i) => key_words(i.item)));
    words_of.set(dish.id, words);
    if (dish.kind === "meal" && is_sweet(r)) sweet.add(dish.id);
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
  if (a.kind === "meal" && sweet.has(a.id) !== sweet.has(b.id)) return 0;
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
  const family = family_of(id);
  if (family) {
    const members = family_members(family).filter((d) => d.id !== id);
    // The ones next to this recipe in the family's order first, so a big family shows its closest versions.
    const at = family.members.indexOf(id);
    const near = members
      .map((d) => ({ d, distance: Math.abs(family.members.indexOf(d.id) - at) }))
      .sort((a, b) => a.distance - b.distance || family.members.indexOf(a.d.id) - family.members.indexOf(b.d.id));
    for (const { d } of near.slice(0, FAMILY_IN_RELATED)) add(d);
  }
  for (const p of ALL_PAIRINGS) {
    if (p.meal.id === id) add(p.drink);
    if (p.drink.id === id) add(p.meal);
  }
  const alike = COLLECTION.filter((d) => d.kind === source.kind && d.id !== id)
    .map((d) => ({ d, score: likeness(source, d) }))
    .filter((m) => m.score > 0)
    .sort((x, y) => y.score - x.score || x.d.name.localeCompare(y.d.name));
  for (const m of alike) if (m.score >= MIN_MATCH[source.kind]) add(m.d);
  for (const m of alike) if (out.length < MIN_RELATED) add(m.d);
  cache.set(id, out);
  return out;
}
