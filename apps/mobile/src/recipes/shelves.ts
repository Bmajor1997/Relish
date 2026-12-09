// The Home screen's shelves: tonight's meal-and-drink pairing and the rows of photos. Everything comes from the
// bundled collection, so Home works offline. Picks change once a day and are the same all day.
import recipes from "./collection.json";
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import { is_vegetable_forward, type RuleRecipe, VEGETABLE_FORWARD_NOTE } from "./vegetableForward";
import { dish_by_id } from "./dishById";
import { recipe_badges, type Badge } from "../health/badges";
import { health_facts } from "../health/facts";
import type { Recipe } from "./types";

type BundledRecipe = {
  prep_minutes: number;
  cook_minutes: number;
  wait_minutes?: number;
  cocktail: { non_alcoholic_version: string | null } | null;
};
const RECIPES = recipes as Record<string, BundledRecipe>;
const BY_ID = new Map(COLLECTION.map((dish) => [dish.id, dish]));

export const dish_minutes = (dish: CollectionDish): number => {
  const r = RECIPES[dish.id];
  return r ? r.prep_minutes + r.cook_minutes + (r.wait_minutes ?? 0) : 0;
};

/** Days since 1 January 1970 in the phone's own time zone, so picks change at local midnight. */
export function local_day(now = new Date()): number {
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
}

/** A shuffle that is the same for the same day, so Home doesn't change every time it's opened. */
function daily_shuffle<T>(items: T[], day: number): T[] {
  const out = [...items];
  let seed = (day * 2654435761) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const pick = (ids: string[]) => ids.flatMap((id) => (BY_ID.has(id) ? [BY_ID.get(id)!] : []));

/** Meals and drinks that go well together, for "Tonight's pick". */
const PAIRINGS: [meal: string, drink: string, line: string][] = [
  ["fish-tacos", "margarita", "Crispy, bright and made for each other"],
  ["pepperoni-pizza", "negroni", "Italian classics, bitter meets savory"],
  ["chicken-tikka-masala", "gin-and-tonic", "A crisp, cooling partner for warm spices"],
  ["paella", "aperol-spritz", "A sunny Spanish feast with a spritz"],
  ["ribeye-steak", "old-fashioned", "A steakhouse night at home"],
  ["shrimp-scampi-pasta", "french-75", "Garlic, lemon and bubbles"],
  ["pad-thai", "mojito", "Sweet, sour and fresh with mint"],
  ["lasagna", "boulevardier", "Rich layers and a warm, bitter sip"],
  ["cheeseburger", "whiskey-sour", "Diner comfort with a frothy sour"],
  ["fish-and-chips", "tom-collins", "Pub classic with a tall, fizzy cooler"],
  ["chicken-shawarma", "paloma", "Spiced and juicy with grapefruit fizz"],
  ["beef-tacos", "mexican-firing-squad", "Taco night with a tequila punch"],
  ["butter-chicken", "moscow-mule", "Creamy curry and spicy ginger"],
  ["grilled-salmon", "gimlet", "Clean, simple and citrusy"],
  ["ramen", "japanese-cocktail", "A cozy bowl and a nutty classic"],
  ["chicken-parmesan", "americano", "Red sauce comfort with a light aperitivo"],
  ["jambalaya", "hurricane", "A New Orleans night in"],
  ["pulled-pork-sandwich", "mint-julep", "Southern barbecue and bourbon"],
  ["beef-bulgogi", "caipiroska", "Sweet-savory beef with a lime crush"],
  ["peruvian-ceviche", "pisco-sour", "Peru on a plate and in a glass"],
  ["trinidadian-doubles", "dark-n-stormy", "Caribbean street food with ginger and rum"],
  ["eggs-benedict", "mimosa", "The brunch power couple"],
  ["spaghetti-carbonara", "martini", "Rich pasta and a crisp, cold martini"],
  ["mushroom-risotto", "bamboo", "Earthy, creamy and a dry sherry sip"],
  ["thai-green-curry", "daiquiri", "Fragrant curry and a sharp, cool daiquiri"],
  ["coq-au-vin", "sidecar", "A French bistro dinner"],
  ["philly-cheesesteak", "salty-dog", "A hearty sandwich and a tart grapefruit cooler"],
  ["chicken-enchiladas", "tommy-s-margarita", "Saucy enchiladas and a clean margarita"],
  ["clam-chowder", "bloody-mary", "Seaside comfort with a savory sip"],
  ["gumbo", "sazerac", "Two New Orleans legends"],
];

export type Pairing = { meal: CollectionDish; drink: CollectionDish; line: string };

export const ALL_PAIRINGS: Pairing[] = PAIRINGS.flatMap(([meal, drink, line]) => {
  const m = BY_ID.get(meal);
  const d = BY_ID.get(drink);
  return m && d ? [{ meal: m, drink: d, line }] : [];
});

export function tonights_pick(day = local_day()): Pairing {
  return ALL_PAIRINGS[((day % ALL_PAIRINGS.length) + ALL_PAIRINGS.length) % ALL_PAIRINGS.length];
}

export type ShelfId =
  | "quick"
  | "classics"
  | "vegetable-forward"
  | "weekend"
  | "alcohol-free"
  | "brunch"
  | "more-drinks"
  | "more-meals"
  | "high-protein"
  | "under-500"
  | "fiber-rich"
  | "low-sugar-drinks"
  | "dry-january";
/** `note` is a short line under the row's title, when the title needs explaining. */
export type Shelf = { id: ShelfId; title: string; note?: string; dishes: CollectionDish[] };

const CLASSICS = pick(
  "old-fashioned manhattan martini negroni daiquiri margarita sidecar sazerac whiskey-sour mojito gimlet tom-collins french-75 aviation last-word boulevardier mai-tai moscow-mule mint-julep cosmopolitan".split(
    " ",
  ),
);
/** The factual badges of a library dish's regular recipe (health/badges.ts), for the healthier rows. */
const badges_of = (dish: CollectionDish): Badge[] =>
  RECIPES[dish.id] ? recipe_badges(health_facts(RECIPES[dish.id] as unknown as Recipe, dish.kind)) : [];
const with_badge = (kind: CollectionDish["kind"], badge: Badge) =>
  COLLECTION.filter((d) => d.kind === kind && badges_of(d).includes(badge));
const ALCOHOL_FREE_VERSIONS = COLLECTION.filter((d) => d.kind === "cocktail" && Boolean(RECIPES[d.id]?.cocktail?.non_alcoholic_version));

/** Dry January: shown in January only (local time). */
export const is_dry_january = (now: Date): boolean => now.getMonth() === 0;

const BRUNCH = pick(
  "eggs-benedict french-toast buttermilk-pancakes belgian-waffles omelet scrambled-eggs huevos-rancheros shakshuka breakfast-burrito chilaquiles oatmeal masala-dosa jamaican-ackee-and-saltfish mimosa bellini bloody-mary bloody-caesar breakfast-martini ramos-gin-fizz irish-coffee".split(
    " ",
  ),
);

/** Every dish on a shelf, for Explore's "See all". */
export const SHELVES: Record<ShelfId, { title: string; note?: string; dishes: CollectionDish[] }> = {
  quick: { title: "30 minutes or less", dishes: COLLECTION.filter((d) => d.kind === "meal" && dish_minutes(d) <= 30) },
  classics: { title: "Classic drinks", dishes: CLASSICS },
  // Meals built mostly around vegetables, beans, fruit or whole grains (see vegetableForward.ts). Never drinks.
  "vegetable-forward": {
    title: "Plant-packed meals",
    note: `Selected by how much of each dish is plants, by weight. ${VEGETABLE_FORWARD_NOTE}`,
    dishes: COLLECTION.filter((d) => d.kind === "meal" && RECIPES[d.id] && is_vegetable_forward(RECIPES[d.id] as unknown as RuleRecipe)),
  },
  weekend: { title: "Weekend projects", dishes: COLLECTION.filter((d) => d.kind === "meal" && dish_minutes(d) >= 120) },
  // Home calls this row "Mocktail hour"; Explore calls it "Alcohol-free and mocktails" (explore.tsx).
  "alcohol-free": {
    title: "Mocktail hour",
    note: "Open one and choose its alcohol-free version.",
    dishes: ALCOHOL_FREE_VERSIONS,
  },
  brunch: { title: "Brunch", dishes: BRUNCH },
  // Extra rows for people who chose "Mostly cocktails" or "Mostly meals" in the first-launch tour.
  "more-drinks": { title: "More drinks for you", dishes: COLLECTION.filter((d) => d.kind === "cocktail") },
  "more-meals": { title: "More meals for you", dishes: COLLECTION.filter((d) => d.kind === "meal") },
  // The healthier rows (health/badges.ts). Explore checks each card's own version; these are the regular recipes.
  "high-protein": { title: "High-protein dinners", dishes: with_badge("meal", "high-protein") },
  "under-500": { title: "Under 500 calories", dishes: with_badge("meal", "under-500") },
  "fiber-rich": { title: "Fiber-rich meals", dishes: with_badge("meal", "fiber-rich") },
  "low-sugar-drinks": { title: "Low-sugar drinks", dishes: with_badge("cocktail", "low-sugar") },
  "dry-january": {
    title: "Dry January",
    note: "Drinks with alcohol-free versions, and meals under 500 calories.",
    dishes: [...ALCOHOL_FREE_VERSIONS, ...with_badge("meal", "under-500")],
  },
};

/** The rows Explore builds from the factual badges, and the badge each one needs. */
export const BADGE_SHELVES: Partial<Record<ShelfId, { kind: CollectionDish["kind"]; badge: Badge }>> = {
  "high-protein": { kind: "meal", badge: "high-protein" },
  "under-500": { kind: "meal", badge: "under-500" },
  "fiber-rich": { kind: "meal", badge: "fiber-rich" },
  "low-sugar-drinks": { kind: "cocktail", badge: "low-sugar" },
};

/** What the person wants more of (from the first-launch tour). Both kinds always show; this changes the mix. */
export type HomeMix = "cocktails" | "meals" | "both";

/**
 * Home's rows for each choice. "Mostly cocktails" puts the drink rows first and adds one more, so roughly two
 * rows in three are drinks; "Mostly meals" does the same for meals; "A bit of both" keeps the original even mix.
 */
const HOME_ROWS: Record<HomeMix, ShelfId[]> = {
  both: ["quick", "classics", "vegetable-forward", "weekend", "alcohol-free", "brunch"],
  cocktails: ["classics", "alcohol-free", "more-drinks", "quick", "vegetable-forward", "brunch"],
  meals: ["quick", "vegetable-forward", "weekend", "more-meals", "brunch", "classics"],
};

export const is_shelf_id = (v: unknown): v is ShelfId => typeof v === "string" && v in SHELVES;

const SHELF_SEED: Record<ShelfId, number> = {
  quick: 0,
  classics: 1,
  "vegetable-forward": 7,
  weekend: 2,
  "alcohol-free": 3,
  brunch: 4,
  "more-drinks": 5,
  "more-meals": 6,
  "high-protein": 8,
  "under-500": 9,
  "fiber-rich": 10,
  "low-sugar-drinks": 11,
  "dry-january": 12,
};

/**
 * The rows on Home: up to 10 dishes from each shelf, in a new order every day, mixed to the person's taste.
 * `vegetable_forward` replaces that row's dishes with the ones labelled for the recipes this person opens (a Premium
 * vegetarian or vegan opens those versions; see cardLabel.ts), so the row and its cards always agree.
 */
export function home_shelves(
  day = local_day(),
  size = 10,
  mix: HomeMix = "both",
  vegetable_forward?: CollectionDish[],
  january = false,
): Shelf[] {
  return [...(january ? (["dry-january"] as ShelfId[]) : []), ...HOME_ROWS[mix]].map((id) => ({
    id,
    title: SHELVES[id].title,
    note: SHELVES[id].note,
    dishes: daily_shuffle(
      id === "vegetable-forward" && vegetable_forward ? vegetable_forward : SHELVES[id].dishes,
      day + SHELF_SEED[id] * 7919,
    ).slice(0, size),
  }));
}

export const find_collection_dish = (id: string): CollectionDish | null => dish_by_id(id);
